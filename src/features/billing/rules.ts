import { linkStartStillRight } from "./first-charge";
import type { MpPreapproval } from "./gateway";
import type { BillingInterval } from "./plans";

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

/** O que se compara entre a linha e a preapproval lida no MP. */
type PlanRow = { id: string; interval: BillingInterval; amountCents: number };
type PlanRead = { externalReference: string | null; amountCents: number; currency: string; interval: BillingInterval };

/**
 * O que o MP devolveu é exatamente o que nós criamos? O valor é o gravado na linha (calculado pelo servidor ao
 * criá-la), nunca o do aviso nem o do plans.json de hoje: mudar o preço não invalida um link já aberto.
 */
export function matchesPlan(sub: PlanRow, mp: PlanRead): boolean {
  return (
    mp.externalReference === sub.id &&
    mp.currency === "BRL" &&
    mp.interval === sub.interval &&
    mp.amountCents === sub.amountCents
  );
}

/**
 * Linha `pending` cuja preapproval o MP diz autorizada ou pausada: se ela nunca vai ativar, o MP cobra sem dar
 * acesso. null = segue o caminho normal (o apply ativa, ou o MP não está cobrando). `not_ours` = a referência não é
 * a da linha, então não dá para cancelar. `collector` = conta que deve receber (null = não confere).
 */
export function ignoredAuthorization(
  row: PlanRow,
  mp: PlanRead & { status: MpPreapproval["status"]; collectorId?: string },
  collector: string | null,
): "cancel" | "not_ours" | null {
  if (mp.status !== "authorized" && mp.status !== "paused") return null;
  if (mp.externalReference !== row.id) return "not_ours";
  const receiverOk = collector === null || mp.collectorId === collector;
  return mp.status === "authorized" && receiverOk && matchesPlan(row, mp) ? null : "cancel";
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
