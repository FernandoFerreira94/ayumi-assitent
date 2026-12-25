import type { BillingPayStatus } from "@/db/schema";
import { trialInfo } from "./trial";

/** Folga para a data de início não chegar no passado ao Mercado Pago (fim do teste ou do período pago). */
const MIN_AHEAD_MS = 10 * 60_000;

/** A data de início pedida, nunca antes dela nem a menos de 10 min de agora (o MP recusa data passada). */
export function notTooSoon(at: Date, now: Date): Date {
  return new Date(Math.max(at.getTime(), now.getTime() + MIN_AHEAD_MS));
}

/** Folga antes da renovação mensal para abrir a troca para anual. */
const YEARLY_SWITCH_MIN_MS = 30 * 60_000;

/** Perto da renovação (ou depois dela) a mensal ainda vai cobrar: abrir a anual agora cobraria as duas. */
export function canSwitchYearly(periodEnd: Date, now: Date): boolean {
  return periodEnd.getTime() - now.getTime() > YEARLY_SWITCH_MIN_MS;
}

/**
 * Link anual pendente que já pode cobrar junto da mensal: o fim do período da substituída ou a data de início do
 * próprio link (que não muda se a mensal renovar antes da conferência) está a 30 min ou menos, ou já passou.
 */
export function yearlyLinkTooLate(periodEnd: Date | null, linkStart: Date | null | undefined, now: Date): boolean {
  return [periodEnd, linkStart].some((at) => !!at && !canSwitchYearly(at, now));
}

/** Data da primeira cobrança de quem assina durante o teste grátis; null = teste encerrado, cobra na hora. */
export function firstChargeAt(trialEndsAt: Date, now: Date): Date | null {
  if (!trialInfo(trialEndsAt, now).active) return null;
  return notTooSoon(new Date(trialEndsAt.getTime() + 1), now);
}

/** Diferença aceita entre a data de um link e a de agora; menor que a folga, para o link reaproveitado não vencer na mão. */
const SAME_DATE_MS = 5 * 60_000;

/**
 * O link pendente ainda cobra na data certa? `linkStart` é a data de início que o Mercado Pago devolve,
 * `wanted` a que um link novo levaria (null = cobra na hora). Sem data pedida, o MP pode devolver a da criação.
 */
export function linkStartStillRight(linkStart: Date | null, wanted: Date | null, createdAt: Date): boolean {
  if (!wanted) return !linkStart || linkStart.getTime() <= createdAt.getTime() + SAME_DATE_MS;
  return !!linkStart && Math.abs(linkStart.getTime() - wanted.getTime()) <= SAME_DATE_MS;
}

/** Último pagamento que não aconteceu ou voltou: o período gravado não foi pago. */
const UNPAID: readonly BillingPayStatus[] = ["rejected", "refunded", "charged_back"];

/**
 * Até quando a conta ainda tem direito a não ser cobrada por causa de uma cancelada: o maior fim de período por vir.
 * Cancelada sem pagamento (no teste, cortesia) conta. `payments` vem do mais novo para o mais antigo.
 * `approved`: dá para dizer que esse período foi pago.
 */
export function paidPeriodEnd(
  subs: { id: string; status: string; currentPeriodEnd: Date | null }[],
  payments: { subscriptionId: string; status: BillingPayStatus }[],
  now: Date,
): { until: Date; approved: boolean } | null {
  let best: { until: Date; approved: boolean } | null = null;
  for (const s of subs) {
    const until = s.currentPeriodEnd;
    if (s.status !== "canceled" || !until || until <= now) continue;
    const last = payments.find((p) => p.subscriptionId === s.id)?.status;
    if (last && UNPAID.includes(last)) continue;
    const approved = last === "approved";
    if (!best || until > best.until || (approved && until.getTime() === best.until.getTime())) best = { until, approved };
  }
  return best;
}

/**
 * Data de início de uma assinatura nova: nunca cobra antes do fim do teste nem de dias já pagos; null = cobra na hora.
 * A ação, a ativação e a tela usam esta mesma conta.
 */
export function chargeStartAt(trialEndsAt: Date | null, paidUntil: Date | null, now: Date): Date | null {
  const trial = trialEndsAt ? firstChargeAt(trialEndsAt, now) : null;
  const paid = paidUntil && paidUntil > now ? notTooSoon(paidUntil, now) : null;
  if (!trial || !paid) return trial ?? paid;
  return trial > paid ? trial : paid;
}
