import { cookies, headers } from "next/headers";
import { isPlatformAdmin } from "@/features/admin/access";
import { checkoutOpen } from "@/features/billing/flags";
import { SITE_PLAN_COOKIE, afterLoginTarget, decodeSiteChoice } from "@/features/billing/site-choice";
import { getSession } from "@/lib/session";
import { landingAfterLogin } from "@/features/admin/landing";
import { inviteFromCookie } from "@/features/team/invite-server";
import { isNativeShell } from "@/features/install/platform";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { entryPending } from "@/features/onboarding/server";

/**
 * Destino logo depois do login (senha, código, Google e app da loja). O dono do produto (ADMIN_USER_IDS) cai no
 * /admin (quem barra os outros é o requireAdmin); o resto vai para o Painel. Só no login: abrir o
 * app depois (start_url /agenda) segue no Painel, e o dono volta ao app pelo menu do /admin.
 *
 * Location RELATIVO de propósito: no Railway o `request.url` de um route handler é o endereço interno do servidor
 * (http://localhost:8080), e `new URL(to, request.url)` mandava o celular para o localhost depois do Google.
 */
export async function GET() {
  const session = await getSession();
  const landing = landingAfterLogin(session ? isPlatformAdmin(session.user.id) : null);
  // Entrou por um convite (Google ou e-mail): primeiro a pergunta "Entrar na equipe de ...?", nunca entrar sozinho
  const invite = session ? await inviteFromCookie() : null;
  // Escolheu um plano no site antes de entrar: volta à página de pagamento (uma vez só; o cookie é apagado)
  const jar = await cookies();
  const choice = decodeSiteChoice(jar.get(SITE_PLAN_COOKIE)?.value);
  // Conta nova (e-mail recém-confirmado ou Google): vai direto ao primeiro acesso, sem depender do redirecionamento
  // do layout do app (que acontece depois de a página já ter começado a abrir)
  const first = !invite && landing === "/agenda" && session ? await stopBeforeApp(session.user.id) : null;
  // No app da loja não existe caminho para /assinar (regra das lojas)
  const canPay = checkoutOpen() && !isNativeShell((await headers()).get("user-agent") ?? "");
  const to = invite ? `/convite/${invite}` : afterLoginTarget({ landing, stop: first, choice, canPay });
  const responseHeaders = new Headers({ Location: to, "Cache-Control": "no-store" });
  if (!invite && jar.has(SITE_PLAN_COOKIE) && landing !== "/login?sessao=invalida") {
    responseHeaders.append("Set-Cookie", `${SITE_PLAN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  }
  return new Response(null, { status: 307, headers: responseHeaders });
}

/**
 * Parada antes do app: /sem-acesso para login sem estabelecimento, /primeiro-acesso com a entrada pendente. Null segue
 * (conta encerrada vai para /agenda, que leva à tela própria).
 */
async function stopBeforeApp(userId: string): Promise<string | null> {
  try {
    const rows = await getDb().execute<{ closed: boolean }>(
      sql`select (t.closed_at is not null) as closed from memberships m join tenants t on t.id = m.tenant_id where m.user_id = ${userId} limit 1`,
    );
    if (!rows[0]) return "/sem-acesso";
    if (rows[0].closed) return null;
    return (await entryPending(userId)) ? "/primeiro-acesso" : null;
  } catch {
    return null;
  }
}
