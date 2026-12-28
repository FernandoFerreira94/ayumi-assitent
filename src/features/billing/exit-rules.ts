import type { BillingPackStatus, BillingPayStatus } from "@/db/schema";
import { addDays, toInstant, todayStr } from "@/lib/dates";
import type { SubStatus } from "./rules";

/**
 * O que acontece com o plano de quem exclui a conta: o que avisar antes e o que fazer no Mercado Pago depois.
 * Regra: sem reembolso, menos no direito de arrependimento (CDC, art. 49), que devolve tudo.
 */

const WITHDRAWAL_DAYS = 7;

export type ExitSub = {
  id: string;
  status: SubStatus;
  mpPreapprovalId: string | null;
  cancelAtPeriodEnd: boolean;
  currentPeriodEnd: Date | null;
  payments: { status: BillingPayStatus; at: Date }[];
};
export type ExitPack = { mpPaymentId: string | null; status: BillingPackStatus; paidAt: Date | null };

/** `refundSince`: devolve toda cobrança aprovada desta data em diante. */
export type ExitTask = { mpPreapprovalId: string; refundSince: Date } | { mpPaymentId: string };

export type ExitPlan = {
  /** Ainda tem cobrança automática para cancelar. */
  renews: boolean;
  /** Fim dos dias já pagos (ISO); null = não há dia pago por vir. */
  paidUntil: string | null;
  /** Está no prazo de arrependimento: o que foi pago volta. */
  refund: boolean;
};

/** Início do prazo de arrependimento: quem pagou deste instante em diante ainda pode desistir (o último dia conta inteiro). */
export function withdrawalStart(now: Date): Date {
  return toInstant(addDays(todayStr(now), -WITHDRAWAL_DAYS), "00:00");
}

/** Situações em que o dinheiro entrou, mesmo que depois tenha voltado. */
const CHARGED: readonly BillingPayStatus[] = ["approved", "refunded", "charged_back"];

const isLive = (s: ExitSub) => s.status === "active" || s.status === "past_due";

/** O prazo conta do primeiro pagamento da assinatura: renovar não abre outro. Sem pagamento, ainda nem começou. */
function inWithdrawal(s: ExitSub, now: Date): boolean {
  const paid = s.payments.filter((p) => CHARGED.includes(p.status)).map((p) => p.at.getTime());
  return !paid.length || Math.min(...paid) >= withdrawalStart(now).getTime();
}

const hasRefund = (s: ExitSub, now: Date) => inWithdrawal(s, now) && s.payments.some((p) => p.status === "approved");

const refundablePacks = (packs: ExitPack[], now: Date) =>
  packs.filter((p) => p.mpPaymentId && p.status === "approved" && p.paidAt && p.paidAt >= withdrawalStart(now));

function paidUntil(s: ExitSub, now: Date): Date | null {
  if (!(isLive(s) || s.status === "canceled") || !s.currentPeriodEnd || s.currentPeriodEnd <= now) return null;
  const last = s.payments.reduce<ExitSub["payments"][number] | null>((a, p) => (!a || p.at > a.at ? p : a), null);
  return last?.status === "approved" ? s.currentPeriodEnd : null;
}

/** O que a folha de excluir avisa; null = não há plano a perder. */
export function exitPlan(subs: ExitSub[], packs: ExitPack[], now: Date): ExitPlan | null {
  const renews = subs.some((s) => isLive(s) && !s.cancelAtPeriodEnd && !!s.mpPreapprovalId);
  const ends = subs.map((s) => paidUntil(s, now)?.getTime() ?? 0);
  const until = Math.max(0, ...ends);
  const refund = subs.some((s) => hasRefund(s, now)) || refundablePacks(packs, now).length > 0;
  if (!renews && !until && !refund) return null;
  return { renews, paidUntil: until ? new Date(until).toISOString() : null, refund };
}

/**
 * O que fica a fazer no Mercado Pago. Assinatura que ainda pode cobrar é sempre conferida lá, mesmo já cancelada
 * aqui. Fora do prazo de arrependimento só volta o que for cobrado depois da exclusão.
 */
export function exitTasks(subs: ExitSub[], packs: ExitPack[], now: Date): ExitTask[] {
  const tasks: ExitTask[] = [];
  for (const s of subs) {
    if (!s.mpPreapprovalId) continue;
    const canCharge = isLive(s) || s.status === "pending";
    if (!canCharge && !(s.status === "canceled" && hasRefund(s, now))) continue;
    tasks.push({ mpPreapprovalId: s.mpPreapprovalId, refundSince: inWithdrawal(s, now) ? withdrawalStart(now) : now });
  }
  for (const p of refundablePacks(packs, now)) tasks.push({ mpPaymentId: p.mpPaymentId! });
  return tasks;
}
