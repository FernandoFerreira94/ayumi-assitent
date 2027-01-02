import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";
import { canonicalRedirect } from "@/lib/canonical-host";
import { SITE_PLAN_COOKIE, SITE_PLAN_MAX_AGE, encodeSiteChoice, parseSiteChoice } from "@/features/billing/site-choice";
import { CONTA_COOKIE, CONTA_MAX_AGE } from "@/features/launch/conta-no-aparelho";
import { SEG_COOKIE, SEG_MAX_AGE, isDeviceSegment, segCookieDomain } from "@/lib/segment-device";

// Checagem otimista (só olha o cookie). A validação real é feita no servidor por requireSession().
// Se o cookie existe mas a sessão não vale mais, requireSession() manda para /login?sessao=invalida:
// aqui apagamos os cookies do Better Auth, senão /login voltaria para /agenda em loop infinito.
const PUBLIC_PATHS = new Set(["/privacidade", "/termos", "/redefinir-senha", "/assinar"]);

/** Endereços fixos do ícone de instalação: num aparelho de barbearia, saem os do Topete (Android e iPhone). */
const TOPETE_ASSETS: Record<string, string> = {
  "/manifest.webmanifest": "/manifest-barbearia.webmanifest",
  "/apple-icon.png": "/icons/apple-icon-topete.png",
};

export function proxy(request: NextRequest) {
  const asset = TOPETE_ASSETS[request.nextUrl.pathname];
  if (asset) {
    const barber = request.cookies.get(SEG_COOKIE)?.value === "barbearia";
    const res = barber ? NextResponse.rewrite(new URL(asset, request.url)) : NextResponse.next();
    // O mesmo endereço muda conforme o aparelho: nada de cache compartilhado
    res.headers.set("Cache-Control", "private, no-cache");
    res.headers.set("Vary", "Cookie");
    return res;
  }
  const res = route(request);
  // Aparelho em que uma conta já entrou: o login não oferece mais o teste grátis. Sessão vencida também conta
  if (getSessionCookie(request) && !request.cookies.has(CONTA_COOKIE)) {
    res.cookies.set(CONTA_COOKIE, "1", { path: "/", maxAge: CONTA_MAX_AGE, sameSite: "lax", httpOnly: true });
  }
  // ?seg=barbearia|salao (links do site): o aparelho lembra, e o login e o ícone seguem o segmento
  const seg = request.nextUrl.searchParams.get("seg");
  if (isDeviceSegment(seg)) {
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    res.cookies.set(SEG_COOKIE, seg, {
      path: "/",
      maxAge: SEG_MAX_AGE,
      sameSite: "lax",
      domain: segCookieDomain(host),
    });
  }
  // ?plano=&ia=&periodo= (Contratar do site): guarda a escolha até o login; o /entrar devolve ao /assinar
  const choice = request.nextUrl.pathname.startsWith("/login") ? parseSiteChoice(request.nextUrl.searchParams) : null;
  if (choice) {
    res.cookies.set(SITE_PLAN_COOKIE, encodeSiteChoice(choice), {
      path: "/",
      maxAge: SITE_PLAN_MAX_AGE,
      sameSite: "lax",
      httpOnly: true,
    });
  }
  return res;
}

function route(request: NextRequest) {
  const canonical = canonicalRedirect(
    request.headers.get("x-forwarded-host") ?? request.headers.get("host"),
    request.nextUrl,
  );
  if (canonical) return NextResponse.redirect(canonical, 308);
  const logged = !!getSessionCookie(request);
  const { pathname, searchParams } = request.nextUrl;
  // Páginas públicas (Google OAuth exige as legais; nova senha vem do link do e-mail): abertas com ou sem login
  // /assinar: o Contratar do site abre o pagamento; a própria página decide o que mostrar para quem não entrou
  // /mapa/<token>: link {mapa} da mensagem, aberto pela cliente (e pela prévia do WhatsApp) sem login
  // /p/<token>: página do sinal pelo Mercado Pago, aberta pela cliente sem login (o token é a credencial)
  // /c/<token>: página "complete seu cadastro" da 1ª mensagem, aberta pelo cliente sem login (o token é a credencial)
  // /s/<nome>: link de agendamento online do estabelecimento, aberto pelo cliente sem login
  if (
    PUBLIC_PATHS.has(pathname) ||
    pathname.startsWith("/s/") ||
    pathname.startsWith("/mapa/") ||
    pathname.startsWith("/p/") ||
    pathname.startsWith("/c/")
  )
    return NextResponse.next();
  // Convite: a pessoa ainda não tem conta; a página mostra o convite e leva ao login
  if (pathname.startsWith("/convite/")) return NextResponse.next();
  if (pathname.startsWith("/login") && searchParams.get("sessao") === "invalida") {
    const res = NextResponse.next();
    for (const { name } of request.cookies.getAll()) {
      if (name.includes("better-auth")) res.cookies.set(name, "", { path: "/", maxAge: 0 });
    }
    return res;
  }
  // Painel do dono: sem login, a rota nem existe (404, sem mandar para o login). Quem está logado e não é admin
  // recebe o 404 do requireAdmin na própria página.
  if (!logged && (pathname === "/admin" || pathname.startsWith("/admin/"))) {
    return NextResponse.rewrite(new URL("/_admin-nao-existe", request.url));
  }
  if (!logged && !pathname.startsWith("/login")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }
  if (logged && pathname.startsWith("/login")) {
    return NextResponse.redirect(new URL("/entrar", request.url));
  }
  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!api|\\.well-known|_next/static|_next/image|icons|manifest-barbearia.webmanifest|sw.js|offline.html|fonts/|icon.png|og.png).*)",
  ],
};
