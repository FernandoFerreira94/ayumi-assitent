import { trialInfo } from "./trial";

/** Folga para a data de início não chegar no passado ao Mercado Pago (fim do teste ou do período pago). */
const MIN_AHEAD_MS = 10 * 60_000;

/** A data de início pedida, nunca antes dela nem a menos de 10 min de agora (o MP recusa data passada). */
export function notTooSoon(at: Date, now: Date): Date {
  return new Date(Math.max(at.getTime(), now.getTime() + MIN_AHEAD_MS));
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
