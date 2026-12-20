import { cookies } from "next/headers";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import {
  billingOAuthEnabled,
  billingOAuthGateway,
  fetchMpAccountName,
  receiverDeps,
  saveReceiver,
} from "@/features/billing/receiver";
import {
  receiverRedirectUri,
  receiverScreen,
  RECEIVER_COOKIE_PATH,
  type ReceiverFlash,
} from "@/features/billing/receiver-urls";
import { readAdminState } from "@/features/payments/oauth-state";
import { errCode, log } from "@/lib/log";

const back = (flash: ReceiverFlash) => new Response(null, { status: 302, headers: { Location: receiverScreen(flash) } });

/**
 * Volta do Mercado Pago depois de autorizar: troca o código pelo token, grava a conta que recebe as assinaturas
 * (cifrada) e registra no histórico de segurança. O código do autenticador já foi conferido antes de sair
 * (`startReceiverConnectAction`): o `state` assinado, só do admin logado, prova isso.
 */
export async function GET(req: Request) {
  const { userId } = await requireAdmin();
  const q = new URL(req.url).searchParams;
  const jar = await cookies();
  const verifier = jar.get("mp_billing_pkce")?.value;
  jar.delete({ name: "mp_billing_pkce", path: RECEIVER_COOKIE_PATH });
  if (q.get("error")) return back("cancelado");
  const state = readAdminState(q.get("state"));
  const code = q.get("code");
  const redirectUri = receiverRedirectUri();
  if (!state || state.userId !== userId || !code || !verifier || !redirectUri || !billingOAuthEnabled()) return back("erro");
  try {
    const tokens = await billingOAuthGateway().exchangeCode({ code, codeVerifier: verifier, redirectUri });
    const name = await fetchMpAccountName(tokens.accessToken);
    const r = await saveReceiver(receiverDeps(), tokens, { name });
    if (!r.ok) return back("travada");
    await logAdminAccess({
      userId,
      action: r.kind === "changed" ? "billing_receiver_changed" : "billing_receiver_connected",
      target: `…${tokens.userId.slice(-4)}`,
    });
    return back("ok");
  } catch (e) {
    log("error", "receiver_connect_failed", errCode(e));
    return back("erro");
  }
}
