import "server-only";
import { and, eq, lte, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { tenants, waitlistEntries, waitlistOffers } from "@/db/schema";
import { waitlistAvisos } from "@/features/notifications/core";
import { sendToAll, type PushRun } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { errCode } from "@/lib/log";
import { matchWaitlist } from "./match";


/** Estúdio da transação (RLS): evita passar o id por todo lado. */
const TENANT = sql`nullif(current_setting('app.tenant_id', true), '')::uuid`;

/**
 * Uma rodada de um estúdio: vence as entradas velhas, acha os horários que servem e avisa só o que ainda não foi
 * avisado (o UNIQUE de `waitlist_offers` decide). Vários horários novos viram um único push, para não encher a tela.
 */
export async function notifyWaitlist(tx: Tx, port: PushPort, now: Date): Promise<PushRun> {
  await tx
    .update(waitlistEntries)
    .set({ status: "expired" })
    .where(and(eq(waitlistEntries.status, "waiting"), lte(waitlistEntries.expiresAt, now)));

  const openings = await matchWaitlist(tx, now);
  const fresh: typeof openings = [];
  for (const o of openings) {
    const inserted = await tx
      .insert(waitlistOffers)
      .values(o.entries.map((e) => ({ tenantId: TENANT, entryId: e.id, slotStart: o.slotStart })))
      .onConflictDoNothing()
      .returning({ entryId: waitlistOffers.entryId });
    const ids = new Set(inserted.map((r) => r.entryId));
    const entries = o.entries.filter((e) => ids.has(e.id));
    if (entries.length > 0) fresh.push({ ...o, entries });
  }
  if (fresh.length === 0) return { sent: 0, removed: 0, failed: 0 };

  const [first] = waitlistAvisos(fresh);
  return sendToAll(tx, port, {
    title: "bubbly",
    body:
      fresh.length === 1 ? `${first.title}. ${first.hint}` : `Abriram ${fresh.length} horários para a lista de espera.`,
    url: `/calendario?d=${fresh[0].date}`,
    tag: "waitlist",
  });
}

/** Todos os estúdios. Erro de um não para os outros. */
export async function runWaitlist(port: PushPort, now = new Date()): Promise<PushRun> {
  const all = await getDb().select({ id: tenants.id }).from(tenants);
  const total: PushRun = { sent: 0, removed: 0, failed: 0 };
  for (const t of all) {
    try {
      const r = await withTenant(t.id, (tx) => notifyWaitlist(tx, port, now));
      total.sent += r.sent;
      total.removed += r.removed;
      total.failed += r.failed;
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "waitlist_tenant_failed", tenant: t.id, ...errCode(e) }));
      total.failed++;
    }
  }
  return total;
}
