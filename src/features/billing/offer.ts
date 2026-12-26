/**
 * Proposta de quem vai cancelar: 14 dias grátis e 15% em uma mensalidade. Só tipos vêm do banco: a tela também usa
 * as constantes daqui.
 */
import type { billingSubscriptions, PendingPlanChange } from "@/db/schema";
import { autoAgendaPriceCents } from "./plans";

export const OFFER_DAYS = 14;
export const OFFER_PERCENT = 15;
/** O Mercado Pago cancela a assinatura pausada há 90 dias: a nova cobrança fica a no máximo isto de agora. */
export const OFFER_MAX_AHEAD_DAYS = 85;

const DAY_MS = 86_400_000;

export type OfferSub = Pick<
  typeof billingSubscriptions.$inferSelect,
  | "planId"
  | "interval"
  | "autoAgenda"
  | "amountCents"
  | "pendingChange"
  | "status"
  | "cancelAtPeriodEnd"
  | "nextPaymentAt"
  | "currentPeriodEnd"
>;

/** Valor cheio do plano atual: enquanto há desconto, `amount_cents` é o cobrado e o cheio fica na volta agendada. */
export function fullCents(s: Pick<OfferSub, "amountCents" | "pendingChange">): number {
  return s.pendingChange?.offer?.fullCents ?? s.amountCents;
}

/** Desconta só o plano (nunca a Agenda automática), arredondando o preço final para baixo. */
export function discountedCents(s: Pick<OfferSub, "planId" | "interval" | "autoAgenda" | "amountCents">): number {
  const addon = s.autoAgenda ? autoAgendaPriceCents(s.planId, s.interval) : 0;
  return Math.floor(((s.amountCents - addon) * (100 - OFFER_PERCENT)) / 100) + addon;
}

/** A volta ao valor cheio, aplicada na primeira cobrança aprovada. Descida já agendada continua valendo. */
export function offerPendingChange(s: OfferSub, now: Date): PendingPlanChange {
  const next = s.pendingChange ?? {
    planId: s.planId,
    interval: s.interval,
    autoAgenda: s.autoAgenda,
    amountCents: s.amountCents,
  };
  return { ...next, requestedAt: now.toISOString(), offer: { fullCents: s.amountCents } };
}

/** Quem pode receber a proposta, e os valores dela; null = só cancelar. */
export function offerFor(
  s: OfferSub,
  c: { usedBefore: boolean; inCourtesy: boolean },
  now: Date,
): { fullCents: number; discountedCents: number } | null {
  if (c.usedBefore || c.inCourtesy) return null;
  if (s.interval !== "month" || s.status !== "active" || s.cancelAtPeriodEnd) return null;
  const anchor = s.nextPaymentAt ?? s.currentPeriodEnd ?? now;
  const charge = Math.max(anchor.getTime(), now.getTime()) + OFFER_DAYS * DAY_MS;
  if (charge - now.getTime() > OFFER_MAX_AHEAD_DAYS * DAY_MS) return null;
  return { fullCents: s.amountCents, discountedCents: discountedCents(s) };
}
