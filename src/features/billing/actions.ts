"use server";

import { and, count, desc, eq, gte, inArray, isNotNull, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { billingSubscriptions, tenants, type PendingPlanChange } from "@/db/schema";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { nativeShellRequest } from "@/features/install/server";
import { canAs } from "@/features/team/permissions";
import { applyPreapproval, syncAccountPlan } from "./apply";
import { canBuy } from "./buyable";
import { countActiveProfessionals } from "./seats";
import { closureDates } from "./closure";
import { CourtesyError, grantCourtesy, RETENTION_OFFER_DAYS } from "./courtesy";
import { entitlementsFor } from "./entitlements";
import { canSwitchYearly, chargeStartAt } from "./first-charge";
import { fullCents } from "./offer";
import { billingEnabledFor, canCheckout, checkoutOpenFor, isTestAccount } from "./tenant-flag";
import { forTransaction, MpApiError, type BillingGateway, type MpPreapproval } from "./gateway";
import { cancelOrThrow, expireRow, readLink } from "./preapproval";
import { billingCollectorId } from "./receiver";
import { chargeDay } from "./pay-state";
import { pendingLinkAction } from "./rules";
import { createMercadoPagoBilling } from "./mercadopago-billing";
import {
  AUTO_AGENDA_AVAILABLE,
  getPlan,
  totalCents,
  type BillingInterval,
  type Plan,
} from "./plans";
import { CANCEL_REASON_IDS } from "./ui/cancel-reasons";
import { loadPaid, loadPlanView, tenantInCourtesy, type PlanView } from "./view";

type Db = ReturnType<typeof getDb>;

const MAX_STARTS_PER_HOUR = 5;
const HOUR_MS = 3_600_000;

const startInput = z.object({
  planId: z.string().min(1).max(40),
  interval: z.enum(["month", "year"]),
  autoAgenda: z.boolean(),
  payerEmail: z
    .string()
    .trim()
    .max(254)
    .pipe(z.email()),
});

const changeInput = startInput.omit({ payerEmail: true });

/** Dia da primeira cobrança que a tela mostrou (null = hoje); ausente = a tela não mostra data. Só é comparado. */
const shownDayInput = z.string().max(10).nullable().optional();

const done = () => {
  revalidatePath("/ajustes/plano");
  revalidatePath("/ajustes");
};

/**
 * Volta do Mercado Pago para a página de pagamento; montada da configuração, nunca do request.
 * `voltou=anual` é a volta da troca para anual, que a tela trata à parte.
 */
function backUrl(voltou: "1" | "anual"): string | null {
  const base = process.env.BETTER_AUTH_URL?.replace(/\/$/, "");
  return base ? `${base}/assinar?voltou=${voltou}` : null;
}

function reasonFor(plan: Plan, interval: BillingInterval, autoAgenda: boolean): string {
  return `Bubbly ${plan.name}${autoAgenda ? " + Agenda automática" : ""}${interval === "year" ? " (anual)" : ""}`;
}

/** Pode abrir ou mudar cobrança por este pedido? Nunca de dentro do app da loja (regra das lojas). */
async function canOpenCheckout(tenantId: string): Promise<boolean> {
  return !(await nativeShellRequest()) && (await canCheckout(tenantId));
}

/** Mais de 5 linhas criadas na última hora: limite de inícios e de trocas por estabelecimento. */
async function overHourlyLimit(q: Pick<Db, "select">, tenantId: string, now: Date): Promise<boolean> {
  const [{ n }] = await q
    .select({ n: count() })
    .from(billingSubscriptions)
    .where(
      and(eq(billingSubscriptions.tenantId, tenantId), gte(billingSubscriptions.createdAt, new Date(now.getTime() - HOUR_MS))),
    );
  return n >= MAX_STARTS_PER_HOUR;
}

/** Cancela no MP sem deixar o erro subir: quem chama já decidiu o que é nosso. */
async function cancelQuietly(gw: BillingGateway, id: string): Promise<void> {
  try {
    if ((await gw.getPreapproval(id)).status === "cancelled") return;
    await gw.cancelPreapproval(id);
  } catch (e) {
    if (e instanceof MpApiError && e.status === 404) return;
    log("warn", "billing_cancel_failed", errCode(e));
  }
}

/** Aplica o que o MP devolveu, se a conta que recebe é a nossa. Só fora de transação que trave a linha. */
async function applyFromMp(db: Db, gw: BillingGateway, mp: MpPreapproval, now: Date): Promise<void> {
  const collector = await billingCollectorId();
  if (collector !== null && mp.collectorId !== collector) return;
  const res = await applyPreapproval(db, mp, now);
  if (res.cancelOldMpId) await cancelQuietly(gw, res.cancelOldMpId);
}

type Checkout = {
  tenantId: string;
  planId: Plan["id"];
  interval: BillingInterval;
  autoAgenda: boolean;
  amountCents: number;
  payerEmail: string;
  reason: string;
  replacesId?: string;
  startAt?: Date;
};
type CheckoutResult = { url: string } | { code: ErrorCode };

/**
 * Abre (ou reaproveita) a assinatura pendente do estabelecimento e devolve o link do Mercado Pago.
 * Regra: nunca duas pagáveis ou autorizadas (a troca para anual convive com a que ela substitui até ativar).
 * Um lock por estabelecimento serializa duplo clique e duas abas: só uma linha `pending`
 * e uma preapproval criada. A linha fica gravada mesmo se o MP falhar; o novo clique a reaproveita
 * e o MP devolve a mesma preapproval (chave de idempotência = id da linha).
 * Link que não serve mais é cancelado no MP, confirmado, antes de nascer o novo; link já autorizado
 * lá é aplicado aqui e nenhum outro é criado.
 */
async function openCheckout(db: Db, gw: BillingGateway, c: Checkout, now: Date): Promise<CheckoutResult> {
  // Só a troca para anual substitui outra
  const back = backUrl(c.replacesId ? "anual" : "1");
  if (!back) return { code: "BILLING_UNAVAILABLE" };

  // Autorizada no MP sem o aviso ter chegado: aplica depois do commit, com a linha já solta
  let confirming: MpPreapproval | undefined;
  const mpInTx = await forTransaction(gw);
  const result = await db.transaction(async (tx): Promise<CheckoutResult> => {
    await tx.execute(sqlLock(c.tenantId));

    // A pendente vem antes da vigente: `applyPreapproval` não pega o lock acima, mas trava a linha.
    // Travando primeiro, uma ativação em curso termina antes de lermos a vigente; depois dela, espera por nós.
    const [pending] = await tx
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.tenantId, c.tenantId), eq(billingSubscriptions.status, "pending")))
      .for("update");

    const [live] = await tx
      .select({ id: billingSubscriptions.id, cancelAtPeriodEnd: billingSubscriptions.cancelAtPeriodEnd })
      .from(billingSubscriptions)
      .where(
        and(
          eq(billingSubscriptions.tenantId, c.tenantId),
          inArray(billingSubscriptions.status, ["active", "past_due"]),
        ),
      )
      .limit(1);
    // Com vigente, só a troca dela mesma pode abrir outra
    if (live && live.id !== c.replacesId) return { code: "BILLING_ALREADY_ACTIVE" };
    // A troca só existe enquanto a substituída segue valendo e renovando
    if (c.replacesId && (!live || live.cancelAtPeriodEnd)) return { code: "VALIDATION" };

    let row: typeof billingSubscriptions.$inferSelect | undefined = pending;
    const sameChoice =
      !!pending &&
      pending.planId === c.planId &&
      pending.interval === c.interval &&
      pending.autoAgenda === c.autoAgenda &&
      pending.amountCents === c.amountCents &&
      (pending.replacesId ?? null) === (c.replacesId ?? null);
    let keep = sameChoice;
    let toCancel: string | undefined;

    // O link já existe no MP: relê para saber se ainda pode ser usado
    if (pending?.mpPreapprovalId) {
      let link: MpPreapproval | null;
      try {
        link = await readLink(mpInTx, pending.mpPreapprovalId);
      } catch (e) {
        log("warn", "billing_checkout_failed", errCode(e));
        return { code: "BILLING_UNAVAILABLE" };
      }
      const action = pendingLinkAction(link, { sameChoice, wantedStart: c.startAt ?? null, createdAt: pending.createdAt });
      if (action === "reuse") return { url: link!.initPoint! };
      if (action === "confirming") {
        confirming = link!;
        return { code: "BILLING_ALREADY_ACTIVE" };
      }
      if (action === "dead" && sameChoice) {
        // Link morto: abandona a linha e deixa o próximo clique criar outra
        await expireRow(tx, pending.id, now);
        return { code: "BILLING_UNAVAILABLE" };
      }
      if (action === "replace") toCancel = pending.mpPreapprovalId;
      keep = false;
    }

    if (!row || !keep) {
      if (await overHourlyLimit(tx, c.tenantId, now)) return { code: "RATE_LIMITED" };
      if (toCancel) {
        try {
          await cancelOrThrow(mpInTx, toCancel);
        } catch (e) {
          log("warn", "billing_checkout_failed", errCode(e));
          return { code: "BILLING_UNAVAILABLE" };
        }
      }
      if (row) await expireRow(tx, row.id, now);
      [row] = await tx
        .insert(billingSubscriptions)
        .values({
          tenantId: c.tenantId,
          planId: c.planId,
          interval: c.interval,
          autoAgenda: c.autoAgenda,
          paymentMethod: "card",
          status: "pending",
          amountCents: c.amountCents,
          replacesId: c.replacesId ?? null,
        })
        .returning();
    }

    try {
      const created = await mpInTx.createPreapproval({
        subscriptionId: row.id,
        reason: c.reason,
        payerEmail: c.payerEmail,
        amountCents: row.amountCents,
        interval: row.interval,
        backUrl: back,
        ...(c.startAt ? { startAt: c.startAt } : {}),
      });
      await tx
        .update(billingSubscriptions)
        .set({ mpPreapprovalId: created.id, updatedAt: now })
        .where(eq(billingSubscriptions.id, row.id));
      return { url: created.initPoint };
    } catch (e) {
      // Sem e-mail nem corpo do MP no log
      log("warn", "billing_checkout_failed", errCode(e));
      return { code: "BILLING_UNAVAILABLE" };
    }
  });

  if (confirming) {
    // Falhou aqui: o aviso e o billing-sync aplicam depois; a resposta não muda
    await applyFromMp(db, gw, confirming, now).catch((e) => log("warn", "billing_checkout_failed", errCode(e)));
  }
  return result;
}

const sqlLock = (tenantId: string) => sql`select pg_advisory_xact_lock(hashtext(${`billing:${tenantId}`}))`;

async function accountDates(tenantId: string) {
  const [t] = await getDb()
    .select({ closedAt: tenants.closedAt, trialEndsAt: tenants.trialEndsAt, plan: tenants.plan })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  return t;
}

/** Assinar o plano escolhido. O valor vem do plans.json; nada do que o navegador mandar entra na conta. */
export async function startSubscriptionAction(input: {
  planId: unknown;
  interval: unknown;
  autoAgenda: unknown;
  payerEmail: unknown;
  shownDay?: unknown;
}): Promise<ActionResult<{ url: string }>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!(await canOpenCheckout(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    if (await tenantInCourtesy(tenantId)) return fail("BILLING_COURTESY");
    // "Só consulta" assina normalmente (a ativação zera as datas); conta encerrada precisa "Começar de novo" antes
    const account = await accountDates(tenantId);
    if (account.closedAt) return fail("NOT_ALLOWED");

    const p = startInput.safeParse(input);
    if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
    const { interval, autoAgenda, payerEmail } = p.data;

    const plan = getPlan(p.data.planId);
    if (!plan || !canBuy(plan, account.plan) || (autoAgenda && !AUTO_AGENDA_AVAILABLE)) return fail("BILLING_PLAN_UNAVAILABLE");

    const db = getDb();
    // Mesma regra das vagas: conta profissional ativa, não login
    const team = await withTenant(tenantId, countActiveProfessionals);
    if (team > entitlementsFor(plan.id, false).seats) return fail("BILLING_SEATS_EXCEED", String(team));

    const now = new Date();
    const paidUntil = (await loadPaid(tenantId, now))?.until ?? null;
    const shown = shownDayInput.safeParse(input.shownDay);
    if (!shown.success) return fail("VALIDATION", "shownDay");
    // A data é decidida aqui; se a tela mostrava outra, ela se atualiza e a pessoa toca de novo
    const day = chargeDay(account.trialEndsAt.toISOString(), paidUntil?.toISOString() ?? null, now);
    if (shown.data !== undefined && shown.data !== day) return fail("BILLING_UNAVAILABLE", "shownDay");

    const r = await openCheckout(
      db,
      createMercadoPagoBilling(),
      {
        tenantId,
        planId: plan.id,
        interval,
        autoAgenda,
        amountCents: totalCents(plan, interval, autoAgenda),
        payerEmail,
        reason: reasonFor(plan, interval, autoAgenda),
        // Só é cobrado depois do teste e do que já pagou
        startAt: chargeStartAt(account.trialEndsAt, paidUntil, now) ?? undefined,
      },
      now,
    );
    done();
    return "url" in r ? ok({ url: r.url }) : fail(r.code);
  } catch (e) {
    log("error", "billing_start_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

const feedbackInput = z.object({
  reason: z.enum(CANCEL_REASON_IDS).nullable(),
  marketingOptIn: z.boolean(),
});

/** Datas que a tela de cancelar mostra: usa até o fim do período pago; os 90 dias de só consulta vêm depois. */
function cancelDates(s: { currentPeriodEnd: Date | null; nextPaymentAt: Date | null }, now: Date) {
  const usable = s.currentPeriodEnd ?? s.nextPaymentAt ?? now;
  return { usableUntil: usable.toISOString(), readOnlyUntil: closureDates(usable).purgeAt.toISOString() };
}

/**
 * Cancela a renovação no MP, sem pedir nada: motivo e novidades vêm depois (`saveCancelFeedbackAction`). A assinatura
 * segue valendo até o fim do período já pago; os 90 dias de "só consulta" começam depois dele. Nada é apagado.
 * Repetir não faz nada a mais.
 */
export async function cancelSubscriptionAction(): Promise<ActionResult<{ usableUntil: string; readOnlyUntil: string }>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!(await checkoutOpenFor(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    const now = new Date();
    const gw = await forTransaction(createMercadoPagoBilling());
    const s = await getDb().transaction(async (tx) => {
      await tx.execute(sqlLock(tenantId));
      // Mesma ordem do checkout: a pendente travada antes de ler a vigente
      const [pending] = await tx
        .select()
        .from(billingSubscriptions)
        .where(and(eq(billingSubscriptions.tenantId, tenantId), eq(billingSubscriptions.status, "pending")))
        .for("update");
      const [live] = await tx
        .select()
        .from(billingSubscriptions)
        .where(
          and(
            eq(billingSubscriptions.tenantId, tenantId),
            inArray(billingSubscriptions.status, ["active", "past_due"]),
          ),
        );
      if (!live || live.cancelAtPeriodEnd) return live;

      // Troca para anual ainda pendente não pode reviver o que a pessoa vai cancelar: o link dela morre primeiro.
      // Falha do MP sai antes de qualquer escrita.
      try {
        if (pending?.mpPreapprovalId) {
          const link = await readLink(gw, pending.mpPreapprovalId);
          if (link && link.status !== "cancelled") await cancelOrThrow(gw, pending.mpPreapprovalId);
        }
        if (live.mpPreapprovalId) await cancelOrThrow(gw, live.mpPreapprovalId);
      } catch (e) {
        log("warn", "billing_cancel_failed", errCode(e));
        return "mp_failed" as const;
      }

      await tx
        .update(billingSubscriptions)
        .set({
          canceledAt: now,
          cancelAtPeriodEnd: true,
          updatedAt: now,
        })
        .where(eq(billingSubscriptions.id, live.id));
      if (pending) await expireRow(tx, pending.id, now);
      return live;
    });
    if (!s) return fail("NOT_FOUND");
    if (s === "mp_failed") return fail("BILLING_UNAVAILABLE");

    done();
    return ok(cancelDates(s, now));
  } catch (e) {
    log("error", "billing_cancel_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/**
 * Motivo (opcional) e opt-in de novidades de quem já cancelou. Vale para a assinatura cancelada mais nova da conta;
 * assinatura em dia nunca é alterada.
 */
export async function saveCancelFeedbackAction(input: {
  reason: unknown;
  marketingOptIn: unknown;
}): Promise<ActionResult<null>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!(await checkoutOpenFor(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    const p = feedbackInput.safeParse(input);
    if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));

    const db = getDb();
    const [canceled] = await db
      .select({ id: billingSubscriptions.id })
      .from(billingSubscriptions)
      .where(
        and(
          eq(billingSubscriptions.tenantId, tenantId),
          or(eq(billingSubscriptions.cancelAtPeriodEnd, true), eq(billingSubscriptions.status, "canceled")),
        ),
      )
      .orderBy(desc(billingSubscriptions.createdAt))
      .limit(1);
    if (!canceled) return fail("NOT_FOUND");
    await db
      .update(billingSubscriptions)
      .set({ cancelReason: p.data.reason, marketingOptIn: p.data.marketingOptIn, updatedAt: new Date() })
      .where(and(eq(billingSubscriptions.id, canceled.id), eq(billingSubscriptions.tenantId, tenantId)));
    return ok(null);
  } catch (e) {
    log("error", "billing_cancel_feedback_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/**
 * "Fica mais 14 dias grátis" (etapa 1 ou 2 de cancelar). Uma vez por assinatura: o segundo pedido (duplo clique,
 * outra aba, mês seguinte) não concede nada. A cobrança é pausada no MP e a próxima passa a ser daqui a 14 dias.
 */
export async function acceptRetentionOfferAction(): Promise<ActionResult<{ nextPaymentAt: string }>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!(await checkoutOpenFor(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    const r = await grantCourtesy(
      getDb(),
      createMercadoPagoBilling(),
      { tenantId, days: RETENTION_OFFER_DAYS, source: "cancel_offer", reason: "Aceitou a oferta ao cancelar" },
      new Date(),
    );
    done();
    return ok({ nextPaymentAt: r.nextPaymentAt.toISOString() });
  } catch (e) {
    if (e instanceof CourtesyError) {
      if (e.code === "OFFER_USED") return fail("BILLING_OFFER_USED");
      if (e.code === "NOT_ELIGIBLE") return fail("VALIDATION");
      if (e.code === "NO_SUBSCRIPTION") return fail("NOT_FOUND");
      return fail("BILLING_UNAVAILABLE");
    }
    log("error", "billing_offer_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Mensal para anual: a anual começa no fim do período já pago e substitui a mensal quando ativar. */
export async function switchToYearlyAction(): Promise<ActionResult<{ url: string }>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId, userEmail } = me;
  if (!(await canOpenCheckout(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    const db = getDb();
    const [s] = await db
      .select()
      .from(billingSubscriptions)
      .where(
        and(
          eq(billingSubscriptions.tenantId, tenantId),
          inArray(billingSubscriptions.status, ["active", "past_due"]),
        ),
      );
    if (!s) return fail("NOT_FOUND");
    if (s.interval !== "month" || s.status !== "active" || s.cancelAtPeriodEnd) return fail("VALIDATION");
    const plan = getPlan(s.planId);
    if (!plan) return fail("BILLING_PLAN_UNAVAILABLE");
    const periodEnd = s.currentPeriodEnd ?? s.nextPaymentAt;
    if (!periodEnd) return fail("UNKNOWN");
    const now = new Date();
    if (!canSwitchYearly(periodEnd, now)) return fail("BILLING_UNAVAILABLE");

    // Mantém a Agenda automática se a mensal a incluía
    const autoAgenda = s.autoAgenda;
    const r = await openCheckout(
      db,
      createMercadoPagoBilling(),
      {
        tenantId,
        planId: plan.id,
        interval: "year",
        autoAgenda,
        amountCents: totalCents(plan, "year", autoAgenda),
        payerEmail: userEmail,
        reason: reasonFor(plan, "year", autoAgenda),
        replacesId: s.id,
        // Só cobra quando o que já está pago acabar
        startAt: periodEnd,
      },
      now,
    );
    done();
    return "url" in r ? ok({ url: r.url }) : fail(r.code);
  } catch (e) {
    log("error", "billing_switch_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Na volta do MP: relê a assinatura pendente na API e aplica, sem esperar o aviso. */
export async function syncMySubscriptionAction(): Promise<ActionResult<PlanView>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId, userEmail } = me;
  if (!(await checkoutOpenFor(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    const db = getDb();
    const [pending] = await db
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.tenantId, tenantId), eq(billingSubscriptions.status, "pending")));
    if (pending?.mpPreapprovalId) {
      const gw = createMercadoPagoBilling();
      await applyFromMp(db, gw, await gw.getPreapproval(pending.mpPreapprovalId), new Date());
    }
    done();
    return ok(await loadPlanView(tenantId, userEmail));
  } catch (e) {
    log("warn", "billing_sync_mine_failed", errCode(e));
    return fail("BILLING_UNAVAILABLE");
  }
}

type Upgrade = { tenantId: string; subscriptionId: string; planId: Plan["id"]; autoAgenda: boolean; amountCents: number };

/**
 * Sobe o valor da vigente, com o mesmo lock das outras ações e relendo o estado dentro dele: um cancelamento que
 * chegou junto não é sobrescrito. O link anual aberto para a faixa antiga morre antes (cancelado no MP, confirmado).
 * Se ele já foi autorizado, nada sobe: é aplicado aqui, como no checkout.
 */
async function upgradeSubscription(
  db: Db,
  gw: BillingGateway,
  u: Upgrade,
  now: Date,
): Promise<{ done: true } | { code: ErrorCode }> {
  let confirming: MpPreapproval | undefined;
  const mpInTx = await forTransaction(gw);
  const result = await db.transaction(async (tx): Promise<{ done: true } | { code: ErrorCode }> => {
    await tx.execute(sqlLock(u.tenantId));
    // Mesma ordem do checkout: a pendente travada antes da vigente
    const [pending] = await tx
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.tenantId, u.tenantId), eq(billingSubscriptions.status, "pending")))
      .for("update");
    const [live] = await tx
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.tenantId, u.tenantId), inArray(billingSubscriptions.status, ["active", "past_due"])))
      .for("update");
    if (!live || live.id !== u.subscriptionId || !live.mpPreapprovalId) return { code: "VALIDATION" };
    // Repetido dentro do lock: a proposta pode ter sido aceita agora, e a assinatura pausada recusa valor novo
    if (live.pendingChange?.offer) return { code: "BILLING_OFFER_ACTIVE" };
    if (live.status !== "active" || live.cancelAtPeriodEnd || u.amountCents < live.amountCents) return { code: "VALIDATION" };

    try {
      if (pending?.mpPreapprovalId) {
        const link = await readLink(mpInTx, pending.mpPreapprovalId);
        if (link && link.status !== "cancelled") {
          if (link.status !== "pending") {
            confirming = link;
            return { code: "BILLING_ALREADY_ACTIVE" };
          }
          await cancelOrThrow(mpInTx, pending.mpPreapprovalId);
        }
      }
      // O link já morreu no MP: a linha vence mesmo que o valor novo falhe a seguir
      if (pending) await expireRow(tx, pending.id, now);
      if (u.amountCents > live.amountCents) await mpInTx.updatePreapprovalAmount(live.mpPreapprovalId, u.amountCents);
    } catch (e) {
      log("warn", "billing_change_failed", errCode(e));
      return { code: "BILLING_UNAVAILABLE" };
    }

    await tx
      .update(billingSubscriptions)
      .set({ planId: u.planId, autoAgenda: u.autoAgenda, amountCents: u.amountCents, pendingChange: null, updatedAt: now })
      .where(eq(billingSubscriptions.id, live.id));
    await syncAccountPlan(tx, u.tenantId, u.planId);
    return { done: true };
  });
  if (confirming) {
    await applyFromMp(db, gw, confirming, now).catch((e) => log("warn", "billing_change_failed", errCode(e)));
  }
  return result;
}

type ScheduledPlan = Omit<PendingPlanChange, "requestedAt" | "offer">;

/**
 * Agenda a descida de faixa, ou desfaz a agendada (`next` null), com o lock de cobrança para não cruzar com um aceite
 * da proposta. Com o desconto em curso, a volta ao valor cheio nunca é apagada e mantém a data do aceite.
 */
async function scheduleChange(
  db: Db,
  tenantId: string,
  subscriptionId: string,
  next: ScheduledPlan | null,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    await tx.execute(sqlLock(tenantId));
    const [live] = await tx
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.id, subscriptionId), eq(billingSubscriptions.tenantId, tenantId)))
      .for("update");
    if (!live || live.status !== "active" || live.cancelAtPeriodEnd) return false;

    const held = live.pendingChange;
    let pendingChange: PendingPlanChange | null = next ? { ...next, requestedAt: now.toISOString() } : null;
    if (held?.offer) {
      const current = {
        planId: live.planId,
        interval: live.interval,
        autoAgenda: live.autoAgenda,
        amountCents: held.offer.fullCents,
      };
      pendingChange = { ...(next ?? current), requestedAt: held.requestedAt, offer: held.offer };
    }
    await tx.update(billingSubscriptions).set({ pendingChange, updatedAt: now }).where(eq(billingSubscriptions.id, live.id));
    return true;
  });
}

/**
 * Trocar de faixa ou ligar/desligar a Agenda automática na assinatura vigente.
 * Subir (valor maior ou igual): vale na hora, o valor novo vai ao MP e à linha.
 * Descer: fica em `pending_change` e vale a partir da próxima cobrança aprovada.
 * Com a proposta valendo, subir espera essa cobrança (`BILLING_OFFER_ACTIVE`); a comparação é sempre entre valores cheios.
 * Mensal para anual segue `switchToYearlyAction`; anual para mensal não existe.
 */
export async function changePlanAction(input: {
  planId: unknown;
  interval: unknown;
  autoAgenda: unknown;
}): Promise<ActionResult<{ url?: string }>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!(await canOpenCheckout(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    const p = changeInput.safeParse(input);
    if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
    const { interval, autoAgenda } = p.data;
    const plan = getPlan(p.data.planId);
    const account = await accountDates(tenantId);
    if (!plan || !canBuy(plan, account.plan) || (autoAgenda && !AUTO_AGENDA_AVAILABLE)) return fail("BILLING_PLAN_UNAVAILABLE");

    const db = getDb();
    const now = new Date();
    const [s] = await db
      .select()
      .from(billingSubscriptions)
      .where(
        and(eq(billingSubscriptions.tenantId, tenantId), inArray(billingSubscriptions.status, ["active", "past_due"])),
      );
    if (!s || !s.mpPreapprovalId) return fail("NOT_FOUND");
    if (s.cancelAtPeriodEnd || s.status !== "active") return fail("VALIDATION");

    if (interval !== s.interval) {
      // Só mensal para anual, mantendo faixa e Agenda; qualquer outra combinação é uma troca de cada vez
      if (interval !== "year" || plan.id !== s.planId || autoAgenda !== s.autoAgenda) return fail("VALIDATION");
      return switchToYearlyAction();
    }

    const team = await withTenant(tenantId, countActiveProfessionals);
    if (team > entitlementsFor(plan.id, false).seats) return fail("BILLING_SEATS_EXCEED", String(team));

    const amountCents = totalCents(plan, interval, autoAgenda);
    // Voltou ao que já tem: só desfaz uma descida agendada
    const same = plan.id === s.planId && autoAgenda === s.autoAgenda;
    if (!same && (await overHourlyLimit(db, tenantId, now))) return fail("RATE_LIMITED");

    if (same || amountCents < fullCents(s)) {
      const next = same ? null : { planId: plan.id, interval, autoAgenda, amountCents };
      if (!(await scheduleChange(db, tenantId, s.id, next, now))) return fail("VALIDATION");
      done();
      return ok({});
    }
    if (s.pendingChange?.offer) return fail("BILLING_OFFER_ACTIVE");

    const r = await upgradeSubscription(
      db,
      createMercadoPagoBilling(),
      { tenantId, subscriptionId: s.id, planId: plan.id, autoAgenda, amountCents },
      now,
    );
    if ("code" in r) return fail(r.code);
    done();
    return ok({});
  } catch (e) {
    log("error", "billing_change_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Para onde "Começar de novo" leva: a entrada do estabelecimento (nome, horários, avisos). */
const RESTART_REDIRECT = "/primeiro-acesso";

/**
 * "Começar de novo" na tela Conta encerrada: tira o estabelecimento de `closed_at` (e zera as datas do pós-cancelamento),
 * refaz a entrada (os dados de operação já foram apagados na limpeza dos 90 dias) e põe as assinaturas canceladas antigas
 * em `expired`, para o job `account-closure` não recolocar a conta em "só consulta" por um cancelamento anterior.
 * Pagamentos e o restante do histórico `billing_*` ficam. Só vale para conta encerrada; repetir devolve VALIDATION.
 */
export async function restartAccountAction(): Promise<ActionResult<{ redirect: string }>> {
  const me = await requireTenant();
  if (!canAs(me, "billing.manage")) return fail("FORBIDDEN");
  const { tenantId } = me;
  if (!(await billingEnabledFor(tenantId))) return fail("BILLING_UNAVAILABLE");
  try {
    const now = new Date();
    // Conta de teste: nada foi apagado, então volta ao normal sem refazer a entrada
    const test = await isTestAccount(tenantId);
    const restarted = await getDb().transaction(async (tx) => {
      const moved = await tx
        .update(tenants)
        .set({ closedAt: null, readOnlySince: null, purgeAt: null, purgeWarnedAt: null, billingTest: false })
        .where(and(eq(tenants.id, tenantId), isNotNull(tenants.closedAt)))
        .returning({ id: tenants.id });
      if (!moved.length) return false;
      await tx
        .update(billingSubscriptions)
        .set({ status: "expired", nextPaymentAt: null, updatedAt: now })
        .where(and(eq(billingSubscriptions.tenantId, tenantId), eq(billingSubscriptions.status, "canceled")));
      // A entrada (horários, permissões, tour e tours das páginas) recomeça: o estabelecimento voltou vazio
      if (!test)
        await tx.execute(
          sql`update memberships set onboarding_done_at = null, tour_done_at = null, page_tours_seen = '{}' where tenant_id = ${tenantId}`,
        );
      return true;
    });
    if (!restarted) return fail("VALIDATION");
    log("info", "billing_account_restarted", { tenant: tenantId });
    revalidatePath("/", "layout");
    return ok({ redirect: RESTART_REDIRECT });
  } catch (e) {
    log("error", "billing_restart_failed", errCode(e));
    return fail("UNKNOWN");
  }
}
