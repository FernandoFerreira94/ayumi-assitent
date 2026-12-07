import { canConclude } from "./no-show";
import type { Status } from "./schema";

export type MainAction = "confirm" | "conclude" | null;

/** Ação grande do cartão. "Concluir" só depois do início (ou em Pendências); confirmado futuro não tem. */
export function mainAction(a: { status: Status; past: boolean; startsAt: Date; now: Date }): MainAction {
  const open = a.status === "pending_confirmation" || a.status === "confirmed" || a.status === "reschedule_requested";
  if (!open) return null;
  if (a.status !== "confirmed" && !a.past) return "confirm";
  return a.past || canConclude(a.startsAt, a.now) ? "conclude" : null;
}
