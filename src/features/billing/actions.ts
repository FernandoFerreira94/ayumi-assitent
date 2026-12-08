"use server";

import { and, count, eq, gte, inArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db/client";
import { billingSubscriptions } from "@/db/schema";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { applyPreapproval } from "./apply";
import { entitlementsFor } from "./entitlements";
import { billingEnabled } from "./flags";
import { MpApiError, type BillingGateway } from "./gateway";
import { createMercadoPagoBilling } from "./mercadopago-billing";
import {
  AUTO_AGENDA_AVAILABLE,
  autoAgendaPriceCents,
  getPlan,
  priceCents,
  type BillingInterval,
  type Plan,
} from "./plans";
import { loadPlanView, teamEmails, tenantInCourtesy, type PlanView } from "./view";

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

const done = () => {
  revalidatePath("/ajustes/plano");
  revalidatePath("/ajustes");
};

/** Volta do Mercado Pago para a tela de Plano; montada da configuração, nunca do request. */
function backUrl(): string | null {
  const base = process.env.BETTER_AUTH_URL?.replace(/\/$/, "");
  return base ? `${base}/ajustes/plano?voltou=1` : null;
}

/** Valor da assinatura: plano base mais Agenda automática, sempre do plans.json. */
function amountFor(plan: Plan, interval: BillingInterval, autoAgenda: boolean): number {
  return priceCents(plan, interval) + (autoAgenda ? autoAgendaPriceCents(plan.id, interval) : 0);
}

function reasonFor(plan: Plan, interval: BillingInterval, autoAgenda: boolean): string {
  return `Bubbly ${plan.name}${autoAgenda ? " + Agenda automática" : ""}${interval === "year" ? " (anual)" : ""}`;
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

type Checkout = {
  tenantId: string;
  planId: Plan["id"];
  interval: BillingInterval;
  amountCents: number;
  payerEmail: string;
  reason: string;
  replacesId?: string;
  startAt?: Date;
};
type CheckoutResult = { url: string } | { code: ErrorCode };

/**
 * Abre (ou reaproveita) a assinatura pendente do estabelecimento e devolve o link do Mercado Pago.
 * Um lock por estabelecimento serializa duplo clique e duas abas: só uma linha `pending`
 * e uma preapproval criada. A linha fica gravada mesmo se o MP falhar; o novo clique a reaproveita
 * e o MP devolve a mesma preapproval (chave de idempotência = id da linha).
 */
async function openCheckout(db: Db, gw: BillingGateway, c: Checkout, now: Date): Promise<CheckoutResult> {
  const back = backUrl();
  if (!back) return { code: "BILLING_UNAVAILABLE" };

  const staleMpIds: string[] = [];
  const result = await db.transaction(async (tx): Promise<CheckoutResult> => {
    await tx.execute(sqlLock(c.tenantId));

    const [live] = await tx
      .select({ id: billingSubscriptions.id })
      .from(billingSubscriptions)
      .where(
        and(
          eq(billingSubscriptions.tenantId, c.tenantId),
          inArray(billingSubscriptions.status, ["active", "past_due"]),
        ),
      )
      .limit(1);
    if (live && !c.replacesId) return { code: "BILLING_ALREADY_ACTIVE" };

    let row: typeof billingSubscriptions.$inferSelect | undefined;
    const [pending] = await tx
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.tenantId, c.tenantId), eq(billingSubscriptions.status, "pending")))
      .for("update");

    if (pending) {
      const same =
        pending.planId === c.planId &&
        pending.interval === c.interval &&
        pending.amountCents === c.amountCents &&
        (pending.replacesId ?? null) === (c.replacesId ?? null);
      if (same) {
        row = pending;
      } else {
        // Outra escolha: a pendente antiga vence aqui e some do MP (depois do commit)
        await tx
          .update(billingSubscriptions)
          .set({ status: "expired", nextPaymentAt: null, updatedAt: now })
          .where(eq(billingSubscriptions.id, pending.id));
        if (pending.mpPreapprovalId) staleMpIds.push(pending.mpPreapprovalId);
      }
    }

    if (!row) {
      const [{ n }] = await tx
        .select({ n: count() })
        .from(billingSubscriptions)
        .where(
          and(
            eq(billingSubscriptions.tenantId, c.tenantId),
            gte(billingSubscriptions.createdAt, new Date(now.getTime() - HOUR_MS)),
          ),
        );
      if (n >= MAX_STARTS_PER_HOUR) return { code: "RATE_LIMITED" };
      [row] = await tx
        .insert(billingSubscriptions)
        .values({
          tenantId: c.tenantId,
          planId: c.planId,
          interval: c.interval,
          paymentMethod: "card",
          status: "pending",
          amountCents: c.amountCents,
          replacesId: c.replacesId ?? null,
        })
        .returning();
    }

    try {
      // Duplo clique: o link já existe no MP, relê em vez de criar de novo
      if (row.mpPreapprovalId) {
        const mp = await gw.getPreapproval(row.mpPreapprovalId);
        if (mp.status === "pending" && mp.initPoint) return { url: mp.initPoint };
        if (mp.status === "cancelled") {
          // Link morto: abandona a linha e deixa o próximo clique criar outra
          await tx
            .update(billingSubscriptions)
            .set({ status: "expired", updatedAt: now })
            .where(eq(billingSubscriptions.id, row.id));
          return { code: "BILLING_UNAVAILABLE" };
        }
      }
      const created = await gw.createPreapproval({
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

  for (const id of staleMpIds) await cancelQuietly(gw, id);
  return result;
}

const sqlLock = (tenantId: string) => sql`select pg_advisory_xact_lock(hashtext(${`billing:${tenantId}`}))`;

/** Assinar o plano escolhido. O valor vem do plans.json; nada do que o navegador mandar entra na conta. */
export async function startSubscriptionAction(input: {
  planId: unknown;
  interval: unknown;
  autoAgenda: unknown;
  payerEmail: unknown;
}): Promise<ActionResult<{ url: string }>> {
  const { tenantId } = await requireTenant();
  if (!billingEnabled()) return fail("BILLING_UNAVAILABLE");
  try {
    if (await tenantInCourtesy(tenantId)) return fail("BILLING_COURTESY");

    const p = startInput.safeParse(input);
    if (!p.success) return fail("VALIDATION", String(p.error.issues[0]?.path[0] ?? ""));
    const { interval, autoAgenda, payerEmail } = p.data;

    const plan = getPlan(p.data.planId);
    if (!plan || !plan.sellable || (autoAgenda && !AUTO_AGENDA_AVAILABLE)) return fail("BILLING_PLAN_UNAVAILABLE");

    const db = getDb();
    const team = (await teamEmails(tenantId)).length;
    if (team > entitlementsFor(plan.id, false).seats) return fail("BILLING_SEATS_EXCEED", String(team));

    const r = await openCheckout(
      db,
      createMercadoPagoBilling(),
      {
        tenantId,
        planId: plan.id,
        interval,
        amountCents: amountFor(plan, interval, autoAgenda),
        payerEmail,
        reason: reasonFor(plan, interval, autoAgenda),
      },
      new Date(),
    );
    done();
    return "url" in r ? ok({ url: r.url }) : fail(r.code);
  } catch (e) {
    log("error", "billing_start_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Cancela a renovação no MP. A assinatura segue valendo até o fim do período já pago; nada é apagado. */
export async function cancelSubscriptionAction(): Promise<ActionResult> {
  const { tenantId } = await requireTenant();
  if (!billingEnabled()) return fail("BILLING_UNAVAILABLE");
  try {
    const db = getDb();
    const now = new Date();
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
    if (s.canceledAt) return ok();

    const gw = createMercadoPagoBilling();
    if (s.mpPreapprovalId) {
      try {
        await gw.cancelPreapproval(s.mpPreapprovalId);
      } catch (e) {
        log("warn", "billing_cancel_failed", errCode(e));
        return fail("BILLING_UNAVAILABLE");
      }
    }
    await db
      .update(billingSubscriptions)
      .set({ canceledAt: now, updatedAt: now })
      .where(eq(billingSubscriptions.id, s.id));

    // Troca para anual ainda pendente não pode reviver o que a pessoa acabou de cancelar
    const pend = await db
      .update(billingSubscriptions)
      .set({ status: "expired", nextPaymentAt: null, updatedAt: now })
      .where(and(eq(billingSubscriptions.tenantId, tenantId), eq(billingSubscriptions.status, "pending")))
      .returning({ mp: billingSubscriptions.mpPreapprovalId });
    for (const r of pend) if (r.mp) await cancelQuietly(gw, r.mp);

    done();
    return ok();
  } catch (e) {
    log("error", "billing_cancel_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Mensal para anual: a anual começa no fim do período já pago e substitui a mensal quando ativar. */
export async function switchToYearlyAction(): Promise<ActionResult<{ url: string }>> {
  const { tenantId, userEmail } = await requireTenant();
  if (!billingEnabled()) return fail("BILLING_UNAVAILABLE");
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
    if (s.interval !== "month" || s.status !== "active" || s.canceledAt) return fail("VALIDATION");
    const plan = getPlan(s.planId);
    if (!plan) return fail("BILLING_PLAN_UNAVAILABLE");
    const startAt = s.currentPeriodEnd ?? s.nextPaymentAt;
    if (!startAt) return fail("UNKNOWN");

    // Mantém a Agenda automática se a mensal a incluía (o valor da mensal só bate com uma das combinações)
    const autoAgenda = AUTO_AGENDA_AVAILABLE && s.amountCents === amountFor(plan, "month", true);
    const r = await openCheckout(
      db,
      createMercadoPagoBilling(),
      {
        tenantId,
        planId: plan.id,
        interval: "year",
        amountCents: amountFor(plan, "year", autoAgenda),
        payerEmail: userEmail,
        reason: reasonFor(plan, "year", autoAgenda),
        replacesId: s.id,
        startAt,
      },
      new Date(),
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
  const { tenantId, userEmail } = await requireTenant();
  if (!billingEnabled()) return fail("BILLING_UNAVAILABLE");
  try {
    const db = getDb();
    const [pending] = await db
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.tenantId, tenantId), eq(billingSubscriptions.status, "pending")));
    if (pending?.mpPreapprovalId) {
      const gw = createMercadoPagoBilling();
      const mp = await gw.getPreapproval(pending.mpPreapprovalId);
      const collector = process.env.MP_BILLING_COLLECTOR_ID?.trim() || null;
      if (collector === null || mp.collectorId === collector) {
        const res = await applyPreapproval(db, mp, new Date());
        if (res.cancelOldMpId) await cancelQuietly(gw, res.cancelOldMpId);
      }
    }
    done();
    return ok(await loadPlanView(tenantId, userEmail));
  } catch (e) {
    log("warn", "billing_sync_mine_failed", errCode(e));
    return fail("BILLING_UNAVAILABLE");
  }
}
