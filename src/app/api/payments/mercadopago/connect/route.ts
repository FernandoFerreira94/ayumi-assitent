import { cookies } from "next/headers";
import { requireTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { mpEnabled } from "@/features/payments/accounts";
import { createMercadoPago } from "@/features/payments/mercadopago";
import { pkcePair, signState } from "@/features/payments/oauth-state";
import { mpRedirectUri } from "@/features/payments/urls";

/** "Conectar Mercado Pago" em Ajustes: manda o estabelecimento autorizar o app Bubbly na conta dele. */
export async function GET() {
  if (!mpEnabled()) return new Response(null, { status: 404 });
  const me = await requireTenant();
  // A conta que recebe o dinheiro do salão: só a dona liga
  if (!canAs(me, "salon.settings")) return new Response(null, { status: 403 });
  const { tenantId } = me;
  const redirectUri = mpRedirectUri();
  if (!redirectUri) return new Response(null, { status: 503 });
  const { verifier, challenge } = pkcePair();
  (await cookies()).set("mp_pkce", verifier, {
    httpOnly: true,
    secure: true,
    sameSite: "lax",
    path: "/api/payments/mercadopago",
    maxAge: 600,
  });
  const url = createMercadoPago().authorizeUrl({ state: signState(tenantId), codeChallenge: challenge, redirectUri });
  return Response.redirect(url, 302);
}
