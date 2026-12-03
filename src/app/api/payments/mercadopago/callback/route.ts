import { cookies } from "next/headers";
import { withTenant } from "@/db/client";
import { requireTenant } from "@/lib/tenant";
import { errCode } from "@/lib/log";
import { mpEnabled, saveAccount } from "@/features/payments/accounts";
import { createMercadoPago } from "@/features/payments/mercadopago";
import { readState } from "@/features/payments/oauth-state";
import { mpRedirectUri, settingsUrl } from "@/features/payments/urls";

/** Volta do Mercado Pago depois de autorizar: troca o código pelo token e grava a conta do estabelecimento. */
export async function GET(req: Request) {
  if (!mpEnabled()) return new Response(null, { status: 404 });
  const { tenantId } = await requireTenant();
  const q = new URL(req.url).searchParams;
  const jar = await cookies();
  const verifier = jar.get("mp_pkce")?.value;
  jar.delete({ name: "mp_pkce", path: "/api/payments/mercadopago" });
  const state = readState(q.get("state"));
  const code = q.get("code");
  const redirectUri = mpRedirectUri();
  // O state tem que ser do mesmo estabelecimento logado (ninguém liga a própria conta no estabelecimento de outro)
  if (!state || state.tenantId !== tenantId || !code || !verifier || !redirectUri)
    return Response.redirect(settingsUrl("erro"), 302);
  try {
    const t = await createMercadoPago().exchangeCode({ code, codeVerifier: verifier, redirectUri });
    await withTenant(tenantId, (tx) => saveAccount(tx, tenantId, t));
    return Response.redirect(settingsUrl("ok"), 302);
  } catch (e) {
    console.error(JSON.stringify({ level: "error", msg: "mp_connect_failed", ...errCode(e) }));
    return Response.redirect(settingsUrl("erro"), 302);
  }
}
