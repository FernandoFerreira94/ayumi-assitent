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
import { langSetCookie } from "@/i18n/cookie";
import { languagesEnabled, syncTarget } from "@/i18n/flag";
import { LANG_COOKIE } from "@/i18n/locales";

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
  const app = !invite && landing === "/agenda" && session ? await stopBeforeApp(session.user.id) : null;
  const first = app?.to ?? null;
  // No app da loja não existe caminho para /assinar (regra das lojas)
  const canPay = checkoutOpen() && !isNativeShell((await headers()).get("user-agent") ?? "");
  const to = invite ? `/convite/${invite}` : afterLoginTarget({ landing, stop: first, choice, canPay });
  const responseHeaders = new Headers({ Location: to, "Cache-Control": "no-store" });
  if (!invite && jar.has(SITE_PLAN_COOKIE) && landing !== "/login?sessao=invalida") {
    responseHeaders.append("Set-Cookie", `${SITE_PLAN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  }
  // O idioma da pessoa vale já na primeira tela (outro aparelho ou outra pessoa usou este)
  if (session && app?.member) {
    const enabled = languagesEnabled(session.user.id);
    const locale = syncTarget(app.locale, enabled, app.to === "/primeiro-acesso");
    if (locale && (enabled || jar.get(LANG_COOKIE))) {
      const secure = (await headers()).get("x-forwarded-proto") === "https";
      responseHeaders.append("Set-Cookie", langSetCookie(locale, secure));
    }
  }
  return new Response(null, { status: 307, headers: responseHeaders });
}

/**
 * Parada antes do app: /sem-acesso para login sem estabelecimento, /primeiro-acesso com a entrada pendente. `to` null segue
 * (conta encerrada vai para /agenda, que leva à tela própria). Traz também o idioma salvo da pessoa.
 */
async function stopBeforeApp(userId: string): Promise<{ to: string | null; member: boolean; locale: string | null }> {
  try {
    const rows = await getDb().execute<{ closed: boolean; locale: string | null }>(
      sql`select (t.closed_at is not null) as closed, m.locale from memberships m join tenants t on t.id = m.tenant_id where m.user_id = ${userId} limit 1`,
    );
    if (!rows[0]) return { to: "/sem-acesso", member: false, locale: null };
    const locale = rows[0].locale ?? null;
    if (rows[0].closed) return { to: null, member: true, locale };
    return { to: (await entryPending(userId)) ? "/primeiro-acesso" : null, member: true, locale };
  } catch {
    return { to: null, member: false, locale: null };
  }
}
