import type { MpPayment } from "./gateway";

export type Decision = "confirm" | "pending" | "mismatch" | "refund" | "ignore";

/**
 * O que fazer com um pagamento lido na API do Mercado Pago (nunca no corpo do webhook). Só confirma se for
 * desta cobrança, na conta deste estabelecimento, aprovado, em reais e no valor exato pedido.
 */
export function decideConfirmation(
  charge: { id: string; amountCents: number },
  payment: MpPayment,
  account: { mpUserId: string },
): Decision {
  if (payment.externalReference !== charge.id) return "ignore";
  if (payment.collectorId !== undefined && payment.collectorId !== account.mpUserId) return "ignore";
  if (payment.status === "refunded" || payment.status === "charged_back") return "refund";
  if (payment.status !== "approved") return "pending";
  if (payment.currency !== "BRL" || payment.amountCents !== charge.amountCents) return "mismatch";
  return "confirm";
}

/**
 * Até quando o link do sinal vale: 24 h ou 2 h antes do horário, o que vier antes. Menos de 30 min (mínimo do
 * Pix no Mercado Pago) = não dá para cobrar pela página.
 */
export function chargeExpiry(startsAt: Date, now: Date): Date | null {
  const end = Math.min(now.getTime() + 24 * 3_600_000, startsAt.getTime() - 2 * 3_600_000);
  return end - now.getTime() < 30 * 60_000 ? null : new Date(end);
}
