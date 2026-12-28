import { errCode, log } from "@/lib/log";
import type { PushPayload } from "@/features/push/port";

/** Cobrança do Mercado Pago que o código não consegue dar acesso: alguém da Bubbly precisa olhar. */
export type BillingProblem =
  | "billing_authorization_not_applied"
  | "billing_authorization_not_ours"
  | "billing_authorization_on_expired"
  | "billing_exit_failed";

const TEXT: Record<BillingProblem, string> = {
  billing_authorization_not_applied:
    "Autorização fora do padrão: será cancelada no Mercado Pago. Confira se houve cobrança para estornar.",
  billing_authorization_not_ours:
    "Autorização com referência que não é da linha: nada foi cancelado. Confira no Mercado Pago.",
  billing_authorization_on_expired:
    "Autorização em link já vencido: será cancelada. Confira se houve cobrança para estornar.",
  billing_exit_failed:
    "Conta excluída e o cancelamento ou a devolução ainda não saiu. Seguimos tentando; confira no Mercado Pago (tabela billing_exit_tasks).",
};

/** Por processo (sem tabela própria): evita repetir o aviso a cada rodada do `billing-sync` ou reenvio do MP. */
const alerted = new Set<string>();

async function sendToOwner(payload: PushPayload): Promise<void> {
  const { notifyOwner } = await import("@/features/admin/notify-owner");
  // notifyOwner não lança: sem nenhum canal entregue, o aviso conta como falho para ser tentado de novo
  const { ntfy, pushed } = await notifyOwner(payload, { tags: "warning", priority: "high" });
  if (!ntfy && !pushed) throw new Error("owner_not_notified");
}

/** Loga o erro e avisa o admin uma vez. Leva só o id da linha. Nunca lança; dentro de transação, não aguardar. */
export async function reportBillingProblem(
  problem: BillingProblem,
  subscriptionId: string,
  send: (payload: PushPayload) => Promise<void> = sendToOwner,
): Promise<void> {
  log("error", problem, { subscription: subscriptionId });
  const key = `${problem}:${subscriptionId}`;
  if (alerted.has(key)) return;
  alerted.add(key);
  try {
    await send({
      title: "Bubbly Admin · cobrança",
      body: `${TEXT[problem]} Assinatura ${subscriptionId}.`,
      url: "/admin",
      tag: `admin-billing-${subscriptionId}`,
    });
  } catch (e) {
    alerted.delete(key);
    log("warn", "billing_alert_failed", errCode(e));
  }
}
