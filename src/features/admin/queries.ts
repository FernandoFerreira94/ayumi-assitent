import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { checkoutOpen } from "@/features/billing/flags";
import { requireAdmin } from "./guard";
import {
  toOverviewRow,
  toPaymentRow,
  toTrialRow,
  type BillingPaymentJoinRow,
  type BillingSubJoinRow,
  type TrialJoinRow,
} from "./billing-rows";
import { hasRealBilling } from "./test-plan-core";
import type { TestPlanAccount, TestPlanState } from "./test-plan-rules";
import type { BillingHealth, CourtesyRow, MrrMonthRow, OverviewRow, PaymentRow, SubscriptionEventRow } from "./types";

/**
 * Leituras de COBRANÇA do painel do dono. Cada uma confere o admin de novo (defesa em profundidade).
 * Leem billing_* como dono do banco (padrão de platform.ts). Com o cadastro do pagamento fechado (checkoutOpen), BILLING_LIVE = false:
 * as telas mostram "Cobrança ainda não está no ar" e as funções devolvem vazio sem tocar no banco.
 * MRR por mês e eventos continuam vazios (ainda não há histórico de mudança de plano).
 */
export const BILLING_LIVE = checkoutOpen();

/** Última assinatura de cada estabelecimento (ignora as ainda pendentes de checkout). */
export async function getOverview(): Promise<OverviewRow[]> {
  await requireAdmin();
  if (!BILLING_LIVE) return [];
  const rows = await getDb().execute<BillingSubJoinRow>(sql`
    select distinct on (s.tenant_id)
      s.tenant_id as "tenantId", t.name as "salonName",
      coalesce(t.owner_name, o.name, '') as "ownerName", coalesce(o.email, '') as "ownerEmail",
      s.plan_id as "planId", s.interval, s.payment_method as "paymentMethod", s.status,
      s.amount_cents as "amountCents", s.mp_preapproval_id as "mpPreapprovalId",
      s.current_period_end as "currentPeriodEnd", s.next_payment_at as "nextPaymentAt",
      s.canceled_at as "canceledAt", s.cancel_reason as "cancelReason", s.created_at as "createdAt", s.updated_at as "updatedAt",
      (select max(p.paid_at) from billing_payments p where p.subscription_id = s.id and p.status = 'approved') as "lastPaidAt"
    from billing_subscriptions s
    join tenants t on t.id = s.tenant_id
    left join lateral (
      select u.name, u.email from memberships m join "user" u on u.id = m.user_id
      where m.tenant_id = s.tenant_id and m.role = 'owner' order by u.email limit 1
    ) o on true
    where s.status <> 'pending' and not t.billing_test
    order by s.tenant_id, s.created_at desc`);
  const now = new Date();
  // Contas em teste grátis: sem nenhuma assinatura de verdade, fora do só consulta e com o teste em curso
  const trials = await getDb().execute<TrialJoinRow>(sql`
    select t.id as "tenantId", t.name as "salonName",
      coalesce(t.owner_name, o.name, '') as "ownerName", coalesce(o.email, '') as "ownerEmail",
      t.trial_ends_at as "trialEndsAt", t.created_at as "createdAt"
    from tenants t
    left join lateral (
      select u.name, u.email from memberships m join "user" u on u.id = m.user_id
      where m.tenant_id = t.id and m.role = 'owner' order by u.email limit 1
    ) o on true
    where t.read_only_since is null and t.closed_at is null and t.trial_ends_at > now() and not t.billing_test
      and not exists (select 1 from billing_subscriptions s where s.tenant_id = t.id and s.status <> 'pending')
    order by t.trial_ends_at, t.id`);
  return [
    ...rows.map((r) => toOverviewRow(r, now)),
    ...trials.map((r) => toTrialRow({ ...r, trialEndsAt: new Date(r.trialEndsAt), createdAt: new Date(r.createdAt) })),
  ];
}

export async function getMrrMonths(): Promise<MrrMonthRow[]> {
  await requireAdmin();
  return [];
}

/** month = 'YYYY-MM' (já validado por quem chama); o mês é o de São Paulo. */
export async function getPayments(month: string): Promise<PaymentRow[]> {
  await requireAdmin();
  if (!BILLING_LIVE) return [];
  const start = `${month}-01`;
  const rows = await getDb().execute<BillingPaymentJoinRow>(sql`
    select p.id, p.tenant_id as "tenantId", t.name as "salonName", s.plan_id as "planId",
      p.payment_method as "paymentMethod", p.status, p.amount_cents as "amountCents",
      p.status_detail as "statusDetail", p.paid_at as "paidAt", p.mp_payment_id as "mpPaymentId",
      p.created_at as "createdAt"
    from billing_payments p
    join tenants t on t.id = p.tenant_id
    join billing_subscriptions s on s.id = p.subscription_id
    where p.created_at >= (${start}::date)::timestamp at time zone 'America/Sao_Paulo'
      and p.created_at < ((${start}::date) + interval '1 month')::timestamp at time zone 'America/Sao_Paulo'
    order by p.created_at desc`);
  return rows.map(toPaymentRow);
}

export async function getEvents(): Promise<SubscriptionEventRow[]> {
  await requireAdmin();
  return [];
}

export async function getBillingHealth(): Promise<BillingHealth> {
  await requireAdmin();
  return { lastEventAt: null, pendingCount: 0, failed24h: 0, oldestPendingAt: null };
}

/** Cortesias e ofertas aceitas do estabelecimento, da mais nova para a mais antiga (histórico do detalhe). */
export async function getCourtesyHistory(tenantId: string): Promise<CourtesyRow[]> {
  const { userId } = await requireAdmin();
  if (!BILLING_LIVE) return [];
  const rows = await getDb().execute<{
    id: string;
    createdAt: string | Date;
    days: number;
    source: CourtesyRow["source"];
    reason: string | null;
    grantedBy: string | null;
  }>(sql`
    select g.id, g.created_at as "createdAt", g.days, g.source, g.reason, g.granted_by as "grantedBy"
    from billing_courtesy_grants g
    where g.tenant_id = ${tenantId}
    order by g.created_at desc`);
  return rows.map((r) => ({
    id: r.id,
    createdAt: new Date(r.createdAt),
    days: r.days,
    source: r.source,
    reason: r.reason,
    byYou: r.source === "admin" && r.grantedBy === userId,
  }));
}

/** Todas as contas, com o plano de teste de cada uma. Funciona com a chave de cobrança ligada ou desligada. */
export async function getTestPlanAccounts(): Promise<TestPlanAccount[]> {
  await requireAdmin();
  const rows = await getDb().execute<TestPlanAccount>(sql`
    select t.id as "tenantId", t.name, coalesce(o.email, '') as "ownerEmail",
      case
        when not t.billing_test then 'off'
        when t.closed_at is not null then 'closed'
        when t.read_only_since is not null then 'read_only'
        else coalesce((select s.plan_id from billing_subscriptions s where s.tenant_id = t.id
          order by s.created_at desc limit 1), 'off')
      end as state,
      t.billing_test as test,
      ${hasRealBilling} as locked
    from tenants t
    left join lateral (
      select u.email from memberships m join "user" u on u.id = m.user_id
      where m.tenant_id = t.id and m.role = 'owner' order by u.email limit 1
    ) o on true
    order by t.billing_test desc, lower(t.name)`);
  return Array.from(rows, (r) => ({ ...r, state: r.state as TestPlanState }));
}
