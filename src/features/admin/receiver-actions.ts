"use server";

import { cookies } from "next/headers";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { billingOAuthEnabled, billingOAuthGateway } from "@/features/billing/receiver";
import { pkcePair, signAdminState } from "@/features/payments/oauth-state";
import { receiverRedirectUri, RECEIVER_COOKIE_PATH } from "@/features/billing/receiver-urls";
import { confirmAdminCode } from "./confirm-code";
import { requireAdmin } from "./guard";

/**
 * Início do OAuth do painel: confere o código do app autenticador e só então devolve o endereço de autorização do
 * Mercado Pago (aplicação "Bubbly Assinaturas"). Serve para conectar a primeira conta, trocar e reconectar.
 * O código não pode ir numa URL, por isso o início é uma action e não uma rota GET.
 */
export async function startReceiverConnectAction(input: { code: unknown }): Promise<ActionResult<{ url: string }>> {
  const { userId } = await requireAdmin();
  const redirectUri = receiverRedirectUri();
  if (!billingOAuthEnabled() || !redirectUri) return fail("BILLING_UNAVAILABLE");
  try {
    const checked = await confirmAdminCode(userId, input.code);
    if (!checked.ok) return checked;
    const { verifier, challenge } = pkcePair();
    (await cookies()).set("mp_billing_pkce", verifier, {
      httpOnly: true,
      secure: true,
      sameSite: "lax",
      path: RECEIVER_COOKIE_PATH,
      maxAge: 600,
    });
    const url = billingOAuthGateway().authorizeUrl({ state: signAdminState(userId), codeChallenge: challenge, redirectUri });
    return ok({ url });
  } catch (e) {
    log("error", "receiver_connect_start_failed", errCode(e));
    return fail("UNKNOWN");
  }
}
