import "server-only";
import { and, asc, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { billingSubscriptions } from "@/db/schema";
import { errCode } from "@/lib/log";
import { applyPreapproval } from "./apply";
import { resumeEndedCourtesies } from "./courtesy";
import { notifyBillingPastDue } from "./notify";
import { MpApiError, type BillingGateway } from "./gateway";
import { syncPendingPacks } from "./pack-purchase";
import { billingCollectorId } from "./receiver";

const PENDING_MIN_AGE_MS = 2 * 60_000; // dá tempo ao aviso normal chegar antes
const PENDING_EXPIRES_MS = 24 * 3_600_000;
const BATCH = 200;

/**
 * De 15 em 15 min: relê no MP as assinaturas que podem ter mudado sem o aviso chegar (aviso perdido,
 * cancelamento direto no painel do MP) e vence as pendentes que passaram de 24 h sem pagar.
 * Decide só pelo que a API devolve (mesmo `applyPreapproval` do webhook); falha numa linha não para as outras.
 * Confere também as compras de pacote pendentes (`syncPendingPacks`).
 */
export async function runBillingSync(gw: BillingGateway, now = new Date()) {
  const db = getDb();
  const collector = await billingCollectorId();
  // Cortesia que acabou volta a cobrar antes da conferência, que então já lê o MP retomado
  let resumed = 0; // só para o log: o formato do retorno da rodada não muda
  try {
    resumed = await resumeEndedCourtesies(gw, now);
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "billing_courtesy_resume_failed", ...errCode(e) }));
  }
  if (resumed > 0) console.log(JSON.stringify({ level: "info", msg: "billing_courtesy_resumed", n: resumed }));
  const rows = await db
    .select({
      id: billingSubscriptions.id,
      status: billingSubscriptions.status,
      mpPreapprovalId: billingSubscriptions.mpPreapprovalId,
      createdAt: billingSubscriptions.createdAt,
    })
    .from(billingSubscriptions)
    .where(
      or(
        and(
          eq(billingSubscriptions.status, "pending"),
          lt(billingSubscriptions.createdAt, new Date(now.getTime() - PENDING_MIN_AGE_MS)),
        ),
        // Sem preapproval (cortesia) não há o que conferir no MP
        and(inArray(billingSubscriptions.status, ["active", "past_due"]), isNotNull(billingSubscriptions.mpPreapprovalId)),
      ),
    )
    .orderBy(asc(billingSubscriptions.updatedAt))
    .limit(BATCH);

  let changed = 0;
  let expired = 0;
  let failed = 0;
  for (const r of rows) {
    try {
      let stillPending = r.status === "pending";
      if (r.mpPreapprovalId) {
        const mp = await gw.getPreapproval(r.mpPreapprovalId);
        if (collector === null || mp.collectorId === collector) {
          const res = await applyPreapproval(db, mp, now);
          if (res.applied !== "unchanged" && res.applied !== "ignored") changed++;
          stillPending = stillPending && (res.applied === "unchanged" || res.applied === "ignored");
          if (res.cancelOldMpId) await cancelInMp(gw, res.cancelOldMpId);
          if (res.applied === "past_due" && res.tenantId) await notifyBillingPastDue(res.tenantId);
        }
      }
      const old = r.createdAt.getTime() <= now.getTime() - PENDING_EXPIRES_MS;
      if (stillPending && old) {
        const done = await db
          .update(billingSubscriptions)
          .set({ status: "expired", nextPaymentAt: null, updatedAt: now })
          .where(and(eq(billingSubscriptions.id, r.id), eq(billingSubscriptions.status, "pending")))
          .returning({ id: billingSubscriptions.id });
        if (done.length) {
          expired++;
          // Se ela for autorizada depois, o MP cobraria uma assinatura que já demos por vencida
          if (r.mpPreapprovalId) await cancelInMp(gw, r.mpPreapprovalId).catch(() => {});
        }
      }
    } catch (e) {
      failed++;
      console.error(JSON.stringify({ level: "warn", msg: "billing_sync_failed", ...errCode(e) }));
    }
  }
  // Depois das assinaturas e à parte: uma falha nos pacotes não as derruba
  try {
    const packs = await syncPendingPacks(db, gw, now);
    if (packs.approved > 0 || packs.failed > 0) {
      console.log(JSON.stringify({ level: "info", msg: "billing_pack_sync", ...packs }));
    }
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "billing_pack_sync_failed", ...errCode(e) }));
  }
  return { checked: rows.length, changed, expired, failed };
}

/** Cancela no MP, a menos que já esteja cancelada lá (ou o MP não a conheça mais). */
async function cancelInMp(gw: BillingGateway, id: string): Promise<void> {
  try {
    if ((await gw.getPreapproval(id)).status === "cancelled") return;
  } catch (e) {
    if (e instanceof MpApiError && e.status === 404) return;
    throw e;
  }
  await gw.cancelPreapproval(id);
}
