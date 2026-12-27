import type { PaymentView } from "./payment";
import { depositWord, isFullRequest } from "./reservation";
import type { Status } from "./schema";
import { statusLabel } from "./status-label";

export type TeamCategory = "off" | "done" | "signal" | "pending" | "confirmed";

/**
 * Categoria do card na lista da equipe (borda da esquerda + texto). A ordem dos `if` é a prioridade:
 * o que já aconteceu vence o sinal em aberto, e o sinal em aberto vence a confirmação.
 */
export function teamCategory(
  a: { status: Status; startsAt: Date; payment: PaymentView; priceCents: number; cancelAskedAt?: Date | null },
  now: Date,
): { key: TeamCategory; text: string } {
  const { text } = statusLabel(
    {
      status: a.status,
      startsAt: a.startsAt,
      depositRequestedCents: a.payment.requestedCents,
      paidCents: a.payment.paidCents,
      cancelAskedAt: a.cancelAskedAt,
    },
    now,
  );
  if (a.status === "no_show" || a.status === "cancelled") return { key: "off", text };
  if (a.status === "done") return { key: "done", text: "Atendido" };
  // `payment.state` e não `statusLabel().reserved`: sinal em aberto também vale depois de confirmado
  if (a.payment.state === "deposit_requested") {
    const full = isFullRequest(a.payment.requestedCents, a.priceCents);
    return { key: "signal", text: `Falta ${depositWord(full).noun}` };
  }
  return { key: a.status === "confirmed" ? "confirmed" : "pending", text };
}
