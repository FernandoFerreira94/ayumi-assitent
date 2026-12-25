import { canConclude } from "./no-show";
import type { Status } from "./schema";

export type MainAction = "confirm" | "conclude" | "cancel" | "reschedule" | null;

/** Ação grande do cartão. "Concluir" só depois do início (ou em Pendências); confirmado futuro não tem. */
export function mainAction(a: {
  status: Status;
  past: boolean;
  startsAt: Date;
  now: Date;
  /** O pedido da cliente (`reschedule_requested`) é de cancelar */
  cancelAsked?: boolean;
}): MainAction {
  const open = a.status === "pending_confirmation" || a.status === "confirmed" || a.status === "reschedule_requested";
  if (!open) return null;
  if (a.status === "reschedule_requested" && a.cancelAsked && !a.past) return "cancel";
  // Pediu para remarcar: a ação grande é a do painel do pedido (`RescheduleOptions`). "Confirmar" aqui valeria o dia antigo
  if (a.status === "reschedule_requested" && !a.past) return "reschedule";
  if (a.status !== "confirmed" && !a.past) return "confirm";
  return a.past || canConclude(a.startsAt, a.now) ? "conclude" : null;
}
