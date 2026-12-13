import "server-only";
import { withTenant } from "@/db/client";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { errCode, log } from "@/lib/log";

/**
 * "Não conseguimos cobrar sua assinatura": avisa no celular de quem tem o aviso ligado, com o caminho para
 * trocar o cartão. Chamar depois do commit. Nunca lança (a cobrança já foi gravada; o push é só aviso).
 */
export async function notifyBillingPastDue(tenantId: string): Promise<void> {
  try {
    const push = pushFromEnv();
    if (!push) return;
    await withTenant(tenantId, (tx) =>
      sendToAll(tx, push, {
        title: "Não conseguimos cobrar seu plano",
        body: "O Mercado Pago tenta de novo nos próximos dias. Se precisar, troque o cartão em Ajustes > Plano.",
        url: "/ajustes/plano",
        tag: "plano-cobranca-recusada",
      }),
    );
  } catch (e) {
    log("warn", "billing_past_due_push_failed", errCode(e));
  }
}
