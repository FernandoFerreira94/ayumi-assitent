import "server-only";
import { and, desc, eq, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { billingCourtesyGrants, billingSubscriptions, tenants } from "@/db/schema";
import { activeCourtesy } from "./courtesy";
import { loadPaidPeriod } from "./paid-period";
import { checkoutOpen, isCourtesyEmail } from "./flags";
import { fullCents, offerFor } from "./offer";
import type { BillingInterval, PlanId } from "./plans";
import { isTestAccount } from "./tenant-flag";
import { trialInfo } from "./trial";

type Env = Record<string, string | undefined>;

export type PlanView = {
  /** Plano da conta (`tenants.plan`), em todo estado: é ele que limita as vagas e o que Meu plano mostra. */
  accountPlan: "individual" | "empresa";
  state: "off" | "courtesy" | "trial" | "none" | "pending" | "active" | "past_due" | "canceled" | "read_only";
  planId: PlanId | null;
  interval: BillingInterval | null;
  amountCents: number | null;
  nextPaymentAt: string | null;
  /** Fim do período já pago (ISO): até quando segue usando se cancelar. */
  currentPeriodEnd: string | null;
  /** Agenda automática está na assinatura. */
  autoAgenda: boolean;
  /** Cortesia por período em curso: a cobrança volta nesta data (ISO). */
  courtesyUntil: string | null;
  /** Proposta de quem vai cancelar (dias grátis e desconto), se esta conta ainda pode recebê-la. */
  offer: { fullCents: number; discountedCents: number } | null;
  /** Valor cheio enquanto há desconto (`amountCents` é o cobrado); senão null. */
  discountFullCents: number | null;
  /** "Só consulta": até quando (ISO, dia em que os dados são apagados); reativar até lá não perde nada. */
  readOnlyUntil: string | null;
  /** Fim do teste grátis (ISO), em qualquer estado, enquanto o teste está em curso; senão null. */
  trialEndsAt: string | null;
  /** Por que a conta está só para consulta: o teste acabou ou a assinatura foi cancelada. */
  readOnlyReason: "trial" | "canceled" | null;
  /** Cancelada: segue valendo até o fim do período já pago. */
  cancelAtPeriodEnd: boolean;
  /** E-mail sugerido no campo "e-mail do pagamento" (o de quem está logado). */
  defaultPayerEmail: string;
};

/** Texto da faixa pequena demais para a equipe (o número muda, então não cabe no catálogo fixo). */
export const seatsExceedMessage = (n: number): string =>
  `Sua equipe tem ${n} ${n === 1 ? "pessoa" : "pessoas"}. Escolha a faixa de ${n} ou mais.`;

/** E-mails de todos os membros do estabelecimento (leitura pelo dono do banco: "user" não tem RLS por estúdio). */
export async function teamEmails(tenantId: string): Promise<string[]> {
  const rows = await getDb().execute<{ email: string }>(
    sql`select u.email from memberships m join "user" u on u.id = m.user_id where m.tenant_id = ${tenantId}`,
  );
  return rows.map((r) => r.email);
}

/** Cortesia vale para o estabelecimento todo: basta um membro estar na lista. */
export async function tenantInCourtesy(tenantId: string, env: Env = process.env): Promise<boolean> {
  return (await teamEmails(tenantId)).some((e) => isCourtesyEmail(e, env));
}

/** Assinaturas do estabelecimento, da mais nova para a mais antiga. */
export const loadSubscriptions = (tx: Tx, tenantId: string) =>
  tx
    .select()
    .from(billingSubscriptions)
    .where(eq(billingSubscriptions.tenantId, tenantId))
    .orderBy(desc(billingSubscriptions.createdAt));

/** A assinatura que está valendo (em dia ou com pagamento atrasado). */
export const liveSubscription = <T extends { status: string }>(subs: T[]): T | undefined =>
  subs.find((x) => x.status === "active" || x.status === "past_due");

/** Período já pago (ou ainda sem cobrança) de uma assinatura cancelada; null = nada pela frente. */
export const loadPaid = (tenantId: string, now: Date) => withTenant(tenantId, (tx) => loadPaidPeriod(tx, tenantId, now));

/** O que a tela de Plano precisa saber agora. Lê pela RLS do estabelecimento. */
export async function loadPlanView(tenantId: string, userEmail: string, env: Env = process.env): Promise<PlanView> {
  const [tenant] = await getDb()
    .select({
      plan: tenants.plan,
      readOnlySince: tenants.readOnlySince,
      purgeAt: tenants.purgeAt,
      closedAt: tenants.closedAt,
      trialEndsAt: tenants.trialEndsAt,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const inTrial = !!tenant && !tenant.closedAt && trialInfo(tenant.trialEndsAt, new Date()).active;
  const base: PlanView = {
    accountPlan: tenant?.plan ?? "individual",
    state: "none",
    planId: null,
    interval: null,
    amountCents: null,
    nextPaymentAt: null,
    currentPeriodEnd: null,
    autoAgenda: false,
    courtesyUntil: null,
    offer: null,
    discountFullCents: null,
    readOnlyUntil: null,
    trialEndsAt: inTrial ? tenant.trialEndsAt.toISOString() : null,
    readOnlyReason: null,
    cancelAtPeriodEnd: false,
    defaultPayerEmail: userEmail,
  };
  const test = await isTestAccount(tenantId);
  if (!checkoutOpen(env) && !test) return { ...base, state: "off" };
  // Na conta de teste a cortesia por e-mail não esconde o estado que o admin escolheu
  if (!test && (await tenantInCourtesy(tenantId, env))) return { ...base, state: "courtesy" };

  const { subs, courtesy, offers } = await withTenant(tenantId, async (tx) => ({
    subs: await loadSubscriptions(tx, tenantId),
    courtesy: await activeCourtesy(tx, tenantId, new Date()),
    offers: await tx
      .select({ id: billingCourtesyGrants.id })
      .from(billingCourtesyGrants)
      .where(and(eq(billingCourtesyGrants.tenantId, tenantId), eq(billingCourtesyGrants.source, "cancel_offer"))),
  }));
  const liveSub = liveSubscription(subs);
  if (!liveSub && tenant?.readOnlySince && !tenant.closedAt) {
    // "Só consulta" vence a pendente: quem reativa volta do Mercado Pago a /assinar, que mostra a confirmação
    const last = subs.find((x) => x.status === "canceled");
    return {
      ...base,
      state: "read_only",
      planId: last?.planId ?? null,
      interval: last?.interval ?? null,
      amountCents: last ? fullCents(last) : null,
      autoAgenda: last?.autoAgenda ?? false,
      readOnlyUntil: tenant.purgeAt ? tenant.purgeAt.toISOString() : null,
      // Sem assinatura cancelada na história, o só consulta veio do fim do teste
      readOnlyReason: last ? "canceled" : "trial",
    };
  }
  const s =
    liveSub ??
    subs.find((x) => x.status === "pending") ??
    subs.find((x) => x.status === "canceled");
  if (!s) {
    // Sem nenhuma assinatura em curso: teste grátis enquanto não vence (depois, o job leva a "só consulta")
    return inTrial ? { ...base, state: "trial" } : base;
  }

  const state = s.status === "expired" ? "none" : s.status;
  const inForce = s.status === "active" || s.status === "past_due";
  const offer =
    s.status === "active" && s.paymentMethod === "card" && s.mpPreapprovalId
      ? offerFor(s, { usedBefore: offers.length > 0, inCourtesy: !!courtesy }, new Date())
      : null;
  const cancelAtPeriodEnd =
    s.status === "canceled"
      ? s.cancelAtPeriodEnd || (!!s.currentPeriodEnd && s.currentPeriodEnd.getTime() > Date.now())
      : s.cancelAtPeriodEnd && (s.status === "active" || s.status === "past_due");
  return {
    ...base,
    state,
    planId: s.planId,
    interval: s.interval,
    amountCents: s.status === "canceled" ? fullCents(s) : s.amountCents,
    nextPaymentAt: s.nextPaymentAt ? s.nextPaymentAt.toISOString() : null,
    currentPeriodEnd: s.currentPeriodEnd ? s.currentPeriodEnd.toISOString() : null,
    autoAgenda: s.autoAgenda,
    courtesyUntil: courtesy && inForce ? courtesy.endsAt.toISOString() : null,
    offer,
    discountFullCents: inForce ? (s.pendingChange?.offer?.fullCents ?? null) : null,
    cancelAtPeriodEnd,
  };
}
