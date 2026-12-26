import { cookies } from "next/headers";
import { withTenant } from "@/db/client";
import { requireTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { errCode } from "@/lib/log";
import { connectAccount, mpEnabled } from "@/features/payments/accounts";
import { createMercadoPago } from "@/features/payments/mercadopago";
import { readState } from "@/features/payments/oauth-state";
import { mpRedirectUri, settingsUrl } from "@/features/payments/urls";

/** Volta do Mercado Pago depois de autorizar: troca o código pelo token, grava a conta e já
 * deixa o sinal pelo Mercado Pago. */
export async function GET(req: Request) {
  if (!mpEnabled()) return new Response(null, { status: 404 });
  const me = await requireTenant();
  // A conta que recebe o dinheiro do salão: só a dona liga
  if (!canAs(me, "salon.settings")) return new Response(null, { status: 403 });
  const { tenantId } = me;
  const q = new URL(req.url).searchParams;
  const jar = await cookies();
  const verifier = jar.get("mp_pkce")?.value;
  jar.delete({ name: "mp_pkce", path: "/api/payments/mercadopago" });
  const from = jar.get("mp_from")?.value;
  jar.delete({ name: "mp_from", path: "/api/payments/mercadopago" });
  const state = readState(q.get("state"));
  const code = q.get("code");
  const redirectUri = mpRedirectUri();
  // Desistiu na tela do Mercado Pago (error=access_denied): nada muda, aviso próprio
  if (q.get("error")) return Response.redirect(settingsUrl("cancelado", from), 302);
  // O state tem que ser do mesmo estabelecimento logado (ninguém liga a própria conta no estabelecimento de outro)
  if (!state || state.tenantId !== tenantId || !code || !verifier || !redirectUri)
    return Response.redirect(settingsUrl("erro", from), 302);
  try {
    const t = await createMercadoPago().exchangeCode({ code, codeVerifier: verifier, redirectUri });
    await withTenant(tenantId, (tx) => connectAccount(tx, tenantId, t));
    return Response.redirect(settingsUrl("ok", from), 302);
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "mp_connect_failed", ...errCode(e) }));
    return Response.redirect(settingsUrl("erro", from), 302);
  }
}
