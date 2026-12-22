import { isReserved } from "./reservation";

export type StatusTone = "wait" | "ok" | "muted" | "fail";

type Input = {
  status: string;
  startsAt: Date;
  depositRequestedCents: number | null;
  paidCents: number;
  /** Preenchido quando o pedido da cliente (`reschedule_requested`) é de cancelar */
  cancelAskedAt?: Date | null;
};

const BY_STATUS: Record<string, { text: string; tone: StatusTone }> = {
  pending_confirmation: { text: "Aguardando confirmação", tone: "wait" },
  confirmed: { text: "Confirmado", tone: "ok" },
  reschedule_requested: { text: "Quer remarcar", tone: "wait" },
  done: { text: "Concluído", tone: "muted" },
  cancelled: { text: "Cancelado", tone: "fail" },
  no_show: { text: "Faltou", tone: "fail" },
};

/**
 * Situação do agendamento em texto e tom, uma verdade para cartão, grade e listas.
 * Reserva (pagamento pedido e ainda não pago) vira "Reservado"; `short` dá a forma curta da grade e das listas.
 */
export function statusLabel(a: Input, now: Date, short = false): { text: string; tone: StatusTone; reserved: boolean } {
  if (isReserved(a, now))
    return { text: short ? "Reservado" : "Reservado · aguardando pagamento", tone: "wait", reserved: true };
  if (a.status === "reschedule_requested" && a.cancelAskedAt)
    return { text: "Quer cancelar", tone: "wait", reserved: false };
  return { ...(BY_STATUS[a.status] ?? { text: "Status desconhecido", tone: "muted" }), reserved: false };
}
