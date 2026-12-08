import "server-only";
import { desc, eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { billingSubscriptions } from "@/db/schema";
import { billingEnabled, isCourtesyEmail } from "./flags";
import type { BillingInterval, PlanId } from "./plans";

type Env = Record<string, string | undefined>;

export type PlanView = {
  state: "off" | "courtesy" | "none" | "pending" | "active" | "past_due" | "canceled";
  planId: PlanId | null;
  interval: BillingInterval | null;
  amountCents: number | null;
  nextPaymentAt: string | null;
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

/** O que a tela de Plano precisa saber agora. Lê pela RLS do estabelecimento. */
export async function loadPlanView(tenantId: string, userEmail: string, env: Env = process.env): Promise<PlanView> {
  const base: PlanView = {
    state: "none",
    planId: null,
    interval: null,
    amountCents: null,
    nextPaymentAt: null,
    cancelAtPeriodEnd: false,
    defaultPayerEmail: userEmail,
  };
  if (!billingEnabled(env)) return { ...base, state: "off" };
  if (await tenantInCourtesy(tenantId, env)) return { ...base, state: "courtesy" };

  const subs = await withTenant(tenantId, (tx) =>
    tx
      .select()
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.tenantId, tenantId))
      .orderBy(desc(billingSubscriptions.createdAt)),
  );
  const s =
    subs.find((x) => x.status === "active" || x.status === "past_due") ??
    subs.find((x) => x.status === "pending") ??
    subs.find((x) => x.status === "canceled");
  if (!s) return base;

  const state = s.status === "expired" ? "none" : s.status;
  const cancelAtPeriodEnd =
    s.status === "canceled"
      ? s.cancelAtPeriodEnd || (!!s.currentPeriodEnd && s.currentPeriodEnd.getTime() > Date.now())
      : s.cancelAtPeriodEnd && (s.status === "active" || s.status === "past_due");
  return {
    ...base,
    state,
    planId: s.planId,
    interval: s.interval,
    amountCents: s.amountCents,
    nextPaymentAt: s.nextPaymentAt ? s.nextPaymentAt.toISOString() : null,
    cancelAtPeriodEnd,
  };
}
