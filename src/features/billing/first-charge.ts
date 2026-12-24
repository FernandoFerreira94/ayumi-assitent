import { trialInfo } from "./trial";

/** Folga para a data de início não chegar no passado ao Mercado Pago quando o teste está no fim. */
const MIN_AHEAD_MS = 10 * 60_000;

/** Data da primeira cobrança de quem assina durante o teste grátis; null = teste encerrado, cobra na hora. */
export function firstChargeAt(trialEndsAt: Date, now: Date): Date | null {
  if (!trialInfo(trialEndsAt, now).active) return null;
  return new Date(Math.max(trialEndsAt.getTime() + 1, now.getTime() + MIN_AHEAD_MS));
}
