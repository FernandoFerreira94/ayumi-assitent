import { getPlan } from "@/features/billing/plans";
import { cancelReasonLabel } from "@/features/billing/ui/cancel-reasons";
import type { BillingPayStatus, BillingSubStatus } from "@/db/schema";
import type { OverviewRow, PaymentRow, SubscriptionStatus } from "./types";

/** Linha de billing_subscriptions já junto com salão, dono e último pagamento aprovado. */
export type BillingSubJoinRow = {
  tenantId: string;
  salonName: string;
  ownerName: string;
  ownerEmail: string;
  planId: string;
  interval: "month" | "year";
  paymentMethod: "card" | "pix";
  status: Exclude<BillingSubStatus, "pending">;
  amountCents: number;
  mpPreapprovalId: string | null;
  currentPeriodEnd: Date | null;
  nextPaymentAt: Date | null;
  canceledAt: Date | null;
  /** Motivo escolhido ao cancelar (coluna cancel_reason, 0124). */
  cancelReason?: string | null;
  createdAt: Date;
  updatedAt: Date;
  lastPaidAt: Date | null;
};

/** Estabelecimento em teste grátis (sem assinatura ainda), junto com o dono. */
export type TrialJoinRow = {
  tenantId: string;
  salonName: string;
  ownerName: string;
  ownerEmail: string;
  trialEndsAt: Date;
  createdAt: Date;
};

export type BillingPaymentJoinRow = {
  id: string;
  tenantId: string;
  salonName: string;
  planId: string | null;
  paymentMethod: "card" | "pix";
  status: BillingPayStatus;
  amountCents: number;
  statusDetail: string | null;
  paidAt: Date | null;
  mpPaymentId: string;
  createdAt: Date;
};

const DAY_MS = 86_400_000;

/** Valores que a cobrança ainda não tem (spec §7.9) ficam fixos; o resto vem das tabelas billing_*. */
export function toOverviewRow(r: BillingSubJoinRow, now: Date = new Date()): OverviewRow {
  const plan = getPlan(r.planId);
  const counts = r.status === "active" || r.status === "past_due";
  const pastDue = r.status === "past_due";
  return {
    tenantId: r.tenantId,
    salonName: r.salonName,
    ownerName: r.ownerName,
    ownerEmail: r.ownerEmail,
    planId: r.planId,
    planName: plan?.name ?? r.planId,
    planKind: plan?.kind ?? "individual",
    planInterval: r.interval,
    status: r.status as SubscriptionStatus,
    founder: false,
    paymentMethod: r.paymentMethod,
    seats: 1,
    activeProfessionals: 1,
    amountCents: r.amountCents,
    // Só quem está pagando (ou atrasado) entra no MRR; anual dividido por 12.
    mrrCents: counts ? (r.interval === "year" ? Math.round(r.amountCents / 12) : r.amountCents) : 0,
    trialEndsAt: null,
    currentPeriodEnd: r.currentPeriodEnd,
    nextDueAt: r.nextPaymentAt,
    cancelAtPeriodEnd: false,
    canceledAt: r.canceledAt,
    cancelReason: cancelReasonLabel(r.cancelReason ?? null),
    pastDueSince: pastDue ? r.updatedAt : null,
    daysPastDue: pastDue ? Math.max(0, Math.floor((now.getTime() - r.updatedAt.getTime()) / DAY_MS)) : null,
    lastPaidAt: r.lastPaidAt,
    providerSubscriptionId: r.mpPreapprovalId,
    createdAt: r.createdAt,
  };
}

/** Conta em teste grátis: aparece em Assinantes como "trialing", sem valor nem MRR. */
export function toTrialRow(r: TrialJoinRow): OverviewRow {
  const plan = getPlan("individual");
  return {
    tenantId: r.tenantId,
    salonName: r.salonName,
    ownerName: r.ownerName,
    ownerEmail: r.ownerEmail,
    planId: "individual",
    planName: "Teste grátis",
    planKind: plan?.kind ?? "individual",
    planInterval: "month",
    status: "trialing",
    founder: false,
    paymentMethod: null,
    seats: 1,
    activeProfessionals: 1,
    amountCents: 0,
    mrrCents: 0,
    trialEndsAt: r.trialEndsAt,
    currentPeriodEnd: null,
    nextDueAt: null,
    cancelAtPeriodEnd: false,
    canceledAt: null,
    cancelReason: null,
    pastDueSince: null,
    daysPastDue: null,
    lastPaidAt: null,
    providerSubscriptionId: null,
    createdAt: r.createdAt,
  };
}

export function toPaymentRow(r: BillingPaymentJoinRow): PaymentRow {
  return {
    paymentId: r.id,
    tenantId: r.tenantId,
    salonName: r.salonName,
    planId: r.planId,
    method: r.paymentMethod,
    status: r.status,
    amountCents: r.amountCents,
    feeCents: null,
    netCents: null,
    periodStart: null,
    periodEnd: null,
    dueAt: null,
    paidAt: r.paidAt,
    failureCode: r.status === "rejected" ? r.statusDetail : null,
    providerPaymentId: r.mpPaymentId,
    createdAt: r.createdAt,
  };
}
