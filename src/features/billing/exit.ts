import "server-only";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { billingExitTasks, billingMessagePacks, billingPayments, billingSubscriptions } from "@/db/schema";
import { errCode, log } from "@/lib/log";
import { reportBillingProblem } from "./alert";
import { billingLock } from "./courtesy";
import { exitTasks, type ExitPack, type ExitSub } from "./exit-rules";
import type { BillingGateway } from "./gateway";
import { cancelOrThrow, readLink } from "./preapproval";

const BATCH = 100;
/** Falhando há mais que isto, alguém da Bubbly precisa olhar. */
const ALERT_AFTER_MS = 3_600_000;

type Task = typeof billingExitTasks.$inferSelect;

/** Assinaturas e pacotes dos estabelecimentos, no formato de `exit-rules`. */
export async function loadExit(
  q: Pick<ReturnType<typeof getDb>, "select">,
  tenantIds: string[],
): Promise<{ subs: ExitSub[]; packs: ExitPack[] }> {
  if (!tenantIds.length) return { subs: [], packs: [] };
  const rows = await q.select().from(billingSubscriptions).where(inArray(billingSubscriptions.tenantId, tenantIds));
  const payments = await q
    .select({
      subscriptionId: billingPayments.subscriptionId,
      status: billingPayments.status,
      paidAt: billingPayments.paidAt,
      createdAt: billingPayments.createdAt,
    })
    .from(billingPayments)
    .where(inArray(billingPayments.tenantId, tenantIds));
  const packs = await q
    .select({
      mpPaymentId: billingMessagePacks.mpPaymentId,
      status: billingMessagePacks.status,
      paidAt: billingMessagePacks.paidAt,
    })
    .from(billingMessagePacks)
    .where(inArray(billingMessagePacks.tenantId, tenantIds));
  const subs = rows.map((r) => ({
    id: r.id,
    status: r.status,
    mpPreapprovalId: r.mpPreapprovalId,
    cancelAtPeriodEnd: r.cancelAtPeriodEnd,
    currentPeriodEnd: r.currentPeriodEnd,
    payments: payments
      .filter((p) => p.subscriptionId === r.id)
      .map((p) => ({ status: p.status, at: p.paidAt ?? p.createdAt })),
  }));
  return { subs, packs };
}

/**
 * Grava o que falta fazer no Mercado Pago, na mesma transação que apaga os estabelecimentos: ou a conta some e a
 * tarefa fica, ou nada acontece. O lock de cobrança impede um checkout de nascer no meio.
 */
export async function queueExit(tx: Tx, tenantIds: string[], now: Date): Promise<string[]> {
  for (const id of [...tenantIds].sort()) await tx.execute(billingLock(id));
  const { subs, packs } = await loadExit(tx, tenantIds);
  const tasks = exitTasks(subs, packs, now);
  if (!tasks.length) return [];
  const rows = await tx
    .insert(billingExitTasks)
    .values(tasks.map((t) => ({ ...t, createdAt: now })))
    .returning({ id: billingExitTasks.id });
  return rows.map((r) => r.id);
}

/**
 * Cancela e devolve o que ficou na fila: na hora da exclusão (`ids`) e de 15 em 15 min pelo worker. Pode repetir:
 * só cancela o que está aberto e só devolve o que ainda não voltou. Falha numa tarefa não para as outras.
 */
export async function runExitTasks(
  gw: BillingGateway,
  now = new Date(),
  ids?: string[],
): Promise<{ done: number; failed: number; open: number }> {
  const r = { done: 0, failed: 0, open: 0 };
  if (ids && !ids.length) return r;
  const db = getDb();
  const open = isNull(billingExitTasks.doneAt);
  const tasks = await db
    .select()
    .from(billingExitTasks)
    .where(ids ? and(open, inArray(billingExitTasks.id, ids)) : open)
    .orderBy(asc(billingExitTasks.attempts), asc(billingExitTasks.createdAt))
    .limit(BATCH);
  for (const t of tasks) {
    let done = false;
    try {
      done = await runTask(gw, t);
      r[done ? "done" : "open"]++;
    } catch (e) {
      r.failed++;
      log("warn", "billing_exit_failed", { task: t.id, ...errCode(e) });
      if (now.getTime() - t.createdAt.getTime() > ALERT_AFTER_MS) await reportBillingProblem("billing_exit_failed", t.id);
    }
    await db
      .update(billingExitTasks)
      .set({ attempts: sql`${billingExitTasks.attempts} + 1`, ...(done ? { doneAt: now } : {}) })
      .where(eq(billingExitTasks.id, t.id));
  }
  return r;
}

/** Devolve se a tarefa acabou; false = há cobrança em andamento, confere de novo na próxima rodada. */
async function runTask(gw: BillingGateway, t: Task): Promise<boolean> {
  if (t.mpPaymentId) return refundOnce(gw, t.mpPaymentId);
  const id = t.mpPreapprovalId!;
  const link = await readLink(gw, id);
  if (!link) return true;
  if (link.status !== "cancelled") await cancelOrThrow(gw, id);
  // Depois de cancelar: pega também a cobrança que saiu entre a exclusão e o cancelamento
  let settled = true;
  for (const charge of await gw.listAuthorizedPayments(id)) {
    if (!charge.paymentId || !charge.paidAt || charge.paidAt < t.refundSince!) continue;
    if (charge.paymentStatus === "approved" || charge.paymentStatus === "pending") {
      settled = (await refundOnce(gw, charge.paymentId)) && settled;
    }
  }
  return settled;
}

/** Devolve o pagamento inteiro, se ele foi aprovado e ainda não voltou. false = o Mercado Pago ainda não decidiu. */
async function refundOnce(gw: BillingGateway, paymentId: string): Promise<boolean> {
  const { status } = await gw.getPayment(paymentId);
  if (status === "pending") return false;
  if (status === "approved") await gw.refundPayment(paymentId);
  return true;
}
