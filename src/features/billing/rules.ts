import { linkStartStillRight } from "./first-charge";
import type { MpPreapproval } from "./gateway";
import { autoAgendaPriceCents, getPlan, priceCents, type BillingInterval } from "./plans";

export type SubStatus = "pending" | "active" | "past_due" | "canceled" | "expired";

/**
 * Status da nossa assinatura a partir do status lido no Mercado Pago.
 * `canceled` e `expired` são finais: nenhum aviso atrasado reativa.
 * `pending` no MP não muda o que já temos.
 */
export function mapPreapprovalStatus(mp: MpPreapproval["status"], current: SubStatus): SubStatus {
  if (current === "canceled" || current === "expired") return current;
  switch (mp) {
    case "authorized":
      return "active";
    case "paused":
      return "past_due";
    case "cancelled":
      // Pendente nunca chegou a ser assinatura: vence. `canceled` é só de quem já assinou (tem pós-cancelamento)
      return current === "pending" ? "expired" : "canceled";
    case "pending":
      return current;
  }
}

/**
 * O que o MP devolveu é exatamente o que nós criamos? Valor vem do plans.json
 * (preço de tabela no cartão, que é o que vai para o `/preapproval`), nunca do aviso.
 */
export function matchesPlan(
  sub: { id: string; planId: string; interval: BillingInterval; autoAgenda?: boolean },
  mp: { externalReference: string | null; amountCents: number; currency: string; interval: BillingInterval },
): boolean {
  const plan = getPlan(sub.planId);
  if (!plan) return false;
  return (
    mp.externalReference === sub.id &&
    mp.currency === "BRL" &&
    mp.interval === sub.interval &&
    mp.amountCents ===
      priceCents(plan, sub.interval) + (sub.autoAgenda ? autoAgendaPriceCents(plan.id, sub.interval) : 0)
  );
}

/**
 * O MP ainda pode cobrar por uma linha que já vencemos? `expired` nunca volta a valer (e nada a reabre),
 * então a preapproval autorizada ou pausada que aponta para ela é sobra e tem de ser cancelada.
 */
export function isStrayPreapproval(row: SubStatus, mp: MpPreapproval["status"]): boolean {
  return row === "expired" && (mp === "authorized" || mp === "paused");
}

export type PendingLinkAction = "reuse" | "replace" | "confirming" | "dead";

/**
 * O que fazer com o link pendente que já existe no Mercado Pago (`null` = o MP não o conhece).
 * `reuse`: devolve o mesmo. `replace`: cancela no MP, confirmado, antes de criar outro.
 * `confirming`: já autorizado (ou pausado) lá, nunca nasce outro. `dead`: nada a cancelar.
 */
export function pendingLinkAction(
  link: Pick<MpPreapproval, "status" | "initPoint" | "startAt"> | null,
  ask: { sameChoice: boolean; wantedStart: Date | null; createdAt: Date },
): PendingLinkAction {
  if (!link || link.status === "cancelled") return "dead";
  if (link.status !== "pending") return "confirming";
  const usable =
    ask.sameChoice && !!link.initPoint && linkStartStillRight(link.startAt ?? null, ask.wantedStart, ask.createdAt);
  return usable ? "reuse" : "replace";
}
