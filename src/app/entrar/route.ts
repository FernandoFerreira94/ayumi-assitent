import { cookies } from "next/headers";
import { isPlatformAdmin } from "@/features/admin/access";
import { billingEnabled } from "@/features/billing/flags";
import { SITE_PLAN_COOKIE, afterLoginTarget, decodeSiteChoice } from "@/features/billing/site-choice";
import { getSession } from "@/lib/session";
import { landingAfterLogin } from "@/features/admin/landing";
import { inviteFromCookie } from "@/features/team/invite-server";

/**
 * Destino logo depois do login (senha, código, Google e app da loja). O dono do produto (ADMIN_USER_IDS) cai no
 * /admin, que continua pedindo o 2FA/step-up pelo requireAdmin; o resto vai para o Painel. Só no login: abrir o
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
  // Escolheu um plano no site antes de entrar: vai direto para a folha de assinar (uma vez sÃ³; o cookie Ã© apagado)
  const jar = await cookies();
  const choice = decodeSiteChoice(jar.get(SITE_PLAN_COOKIE)?.value);
  const to = invite ? `/convite/${invite}` : afterLoginTarget(landing, choice, billingEnabled());
  const headers = new Headers({ Location: to, "Cache-Control": "no-store" });
  if (!invite && jar.has(SITE_PLAN_COOKIE) && landing !== "/login?sessao=invalida") {
    headers.append("Set-Cookie", `${SITE_PLAN_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax`);
  }
  return new Response(null, { status: 307, headers });
}
