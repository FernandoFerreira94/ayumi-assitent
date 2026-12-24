import "server-only";
import { and, asc, eq, inArray, isNotNull, lt, or } from "drizzle-orm";
import { getDb } from "@/db/client";
import { billingSubscriptions } from "@/db/schema";
import { errCode } from "@/lib/log";
import { reportBillingProblem } from "./alert";
import { applyPreapproval } from "./apply";
import { resumeEndedCourtesies } from "./courtesy";
import { notifyBillingPastDue } from "./notify";
import { forTransaction, MpApiError, type BillingGateway, type MpPreapproval } from "./gateway";
import { yearlyLinkTooLate } from "./first-charge";
import { cancelOrThrow, expireRow, readLink } from "./preapproval";
import { syncPendingPacks } from "./pack-purchase";
import { billingCollectorId } from "./receiver";
import { ignoredAuthorization } from "./rules";

const PENDING_MIN_AGE_MS = 2 * 60_000; // dá tempo ao aviso normal chegar antes
const PENDING_EXPIRES_MS = 24 * 3_600_000;
const BATCH = 200;

/**
 * De 15 em 15 min: relê no MP as assinaturas que podem ter mudado sem o aviso chegar (aviso perdido,
 * cancelamento direto no painel do MP) e vence as pendentes que passaram de 24 h sem pagar, o link anual que
 * chegou perto da renovação da mensal e a autorização que nunca vai ativar.
 * Decide só pelo que a API devolve (mesmo `applyPreapproval` do webhook); falha numa linha não para as outras.
 * Linha com id do MP só vence depois do cancelamento confirmado; sem ele, fica como está até a próxima rodada.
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
      tenantId: billingSubscriptions.tenantId,
      replacesId: billingSubscriptions.replacesId,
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
  /** Aplica o que o MP devolveu, se a conta que recebe é a nossa. Devolve se a linha ficou como estava. */
  const apply = async (mp: MpPreapproval): Promise<boolean> => {
    if (collector !== null && mp.collectorId !== collector) return true;
    const res = await applyPreapproval(db, mp, now);
    const unchanged = res.applied === "unchanged" || res.applied === "ignored";
    if (!unchanged) changed++;
    if (res.cancelOldMpId) await cancelInMp(gw, res.cancelOldMpId);
    if (res.applied === "past_due" && res.tenantId) await notifyBillingPastDue(res.tenantId);
    return unchanged;
  };
  for (const r of rows) {
    try {
      let stillPending = r.status === "pending";
      // null = o MP não a conhece: nada a aplicar, e a pendente antiga pode vencer
      const mp = r.mpPreapprovalId ? await readLink(gw, r.mpPreapprovalId) : null;
      if (mp) stillPending = (await apply(mp)) && stillPending;
      else if (r.mpPreapprovalId) console.error(JSON.stringify({ level: "warn", msg: "billing_sync_unknown_preapproval", subscription: r.id }));
      const due =
        stillPending &&
        (r.createdAt.getTime() <= now.getTime() - PENDING_EXPIRES_MS ||
          // Autorizada ou pausada lá e aqui continua pendente: não ativou
          mp?.status === "authorized" ||
          mp?.status === "paused" ||
          (!!r.replacesId && yearlyLinkTooLate(await replacedPeriodEnd(db, r.tenantId, r.replacesId), mp?.startAt, now)));
      if (due) {
        const res = await expirePending(db, gw, r.id, collector, now);
        if (res.expired) expired++;
        // Autorizada entre a leitura e a trava: aplica, já com a linha solta
        else if (res.authorized) await apply(res.authorized);
      }
    } catch (e) {
      failed++;
      console.error(JSON.stringify({ level: "warn", msg: "billing_sync_failed", subscription: r.id, ...errCode(e) }));
      // Fora da transação desfeita: vai para o fim da fila, para não segurar as outras no lote
      await db
        .update(billingSubscriptions)
        .set({ updatedAt: now })
        .where(eq(billingSubscriptions.id, r.id))
        .catch((err) => console.error(JSON.stringify({ level: "warn", msg: "billing_sync_requeue_failed", ...errCode(err) })));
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

/** Fim do período já pago pela assinatura que a anual substitui. */
async function replacedPeriodEnd(db: ReturnType<typeof getDb>, tenantId: string, id: string): Promise<Date | null> {
  const [old] = await db
    .select({ end: billingSubscriptions.currentPeriodEnd, next: billingSubscriptions.nextPaymentAt })
    .from(billingSubscriptions)
    .where(and(eq(billingSubscriptions.id, id), eq(billingSubscriptions.tenantId, tenantId)));
  return old?.end ?? old?.next ?? null;
}

/**
 * Vence uma pendente numa transação só, com a linha travada: lê no MP, cancela e então vence. Falha do
 * cancelamento sobe e desfaz tudo. Autorizada lá e dentro do padrão: não cancela, devolve para quem chamou aplicar.
 * Autorizada ou pausada que nunca vai ativar: avisa o admin e cancela (`ignoredAuthorization`).
 */
async function expirePending(
  db: ReturnType<typeof getDb>,
  gateway: BillingGateway,
  id: string,
  collector: string | null,
  now: Date,
): Promise<{ expired: boolean; authorized?: MpPreapproval }> {
  const gw = await forTransaction(gateway);
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.id, id), eq(billingSubscriptions.status, "pending")))
      .for("update");
    if (!row) return { expired: false };
    if (row.mpPreapprovalId) {
      const link = await readLink(gw, row.mpPreapprovalId);
      if (link?.status === "authorized" || link?.status === "paused") {
        const ignored = ignoredAuthorization(row, link, collector);
        if (!ignored) return { expired: false, authorized: link };
        // Sem aguardar: o aviso usa outra conexão enquanto esta transação segura a dela
        if (ignored === "not_ours") {
          void reportBillingProblem("billing_authorization_not_ours", row.id);
          return { expired: false };
        }
        void reportBillingProblem("billing_authorization_not_applied", row.id);
      }
      // Cancela pelo id gravado na linha, que nós criamos
      if (link && link.status !== "cancelled") await cancelOrThrow(gw, row.mpPreapprovalId);
    }
    await expireRow(tx, row.id, now);
    return { expired: true };
  });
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
