import "server-only";
import { withTenant } from "@/db/client";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { errCode, log } from "@/lib/log";

/**
 * "Não conseguimos cobrar sua assinatura": avisa no celular de quem tem o aviso ligado e leva a Meu plano. O texto é
 * neutro (sem cartão nem Mercado Pago) porque o servidor não sabe se o aparelho é o app do iPhone. Chamar depois do commit. Nunca lança (a cobrança já foi gravada; o push é só aviso).
 */
export async function notifyBillingPastDue(tenantId: string): Promise<void> {
  try {
    const push = pushFromEnv();
    if (!push) return;
    await withTenant(tenantId, (tx) =>
      sendToAll(tx, push, {
        title: "Não conseguimos cobrar seu plano",
        body: "Veja os detalhes em Meu plano.",
        url: "/ajustes/plano",
        tag: "plano-cobranca-recusada",
      }),
    );
  } catch (e) {
    log("warn", "billing_past_due_push_failed", errCode(e));
  }
}
