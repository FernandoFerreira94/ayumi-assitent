import { todayStr } from "@/lib/dates";
import { chargeStartAt } from "./first-charge";
import { fmtPlanDate } from "./ui/status-line";
import type { PlanView } from "./view";

/** O que a página /assinar mostra. */
export type PayState =
  | "app"
  | "visitor"
  | "not_owner"
  | "closed"
  | "soon"
  | "courtesy"
  | "choose"
  | "confirming"
  | "active"
  | "past_due";

/** A ordem das perguntas é a precedência: no app da loja nada se vende, e quem não é dono não vê o plano. */
export function payState(i: {
  native: boolean;
  logged: boolean;
  owner: boolean;
  accountClosed: boolean;
  open: boolean;
  /** Acabou de voltar do Mercado Pago (`?voltou=1`). */
  returned: boolean;
  view: PlanView["state"] | null;
}): PayState {
  if (i.native) return "app";
  if (!i.logged) return "visitor";
  if (!i.owner) return "not_owner";
  if (i.accountClosed) return "closed";
  if (!i.open || i.view === "off") return "soon";
  switch (i.view) {
    case "courtesy":
    case "active":
    case "past_due":
      return i.view;
    // Pendente sem a volta do Mercado Pago = a pessoa desistiu lá: escolhe de novo
    case "pending":
    case "read_only":
      return i.returned ? "confirming" : "choose";
    default:
      return "choose";
  }
}

/** Dia da primeira cobrança ("08/01/2027") no fuso do estabelecimento; null = cobra hoje. */
export function chargeDay(trialEndsAt: string | null, paidUntil: string | null, now: Date): string | null {
  const date = (iso: string | null) => (iso ? new Date(iso) : null);
  const at = chargeStartAt(date(trialEndsAt), date(paidUntil), now);
  return at && todayStr(at) !== todayStr(now) ? fmtPlanDate(at.toISOString()) : null;
}
