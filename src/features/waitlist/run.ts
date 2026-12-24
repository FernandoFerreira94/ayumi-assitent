import "server-only";
import { and, eq, inArray, lte, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { tenants, waitlistEntries, waitlistOffers } from "@/db/schema";
import { waitlistAvisos } from "@/features/notifications/core";
import { sendToAll, type PushRun } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { appointmentRecipients } from "@/features/push/recipients";
import { membersOf } from "@/features/team/membership";
import { firstProfessionalId } from "@/features/team/professional";
import { errCode } from "@/lib/log";
import { matchWaitlist } from "./match";


/** Estúdio da transação (RLS): evita passar o id por todo lado. */
const TENANT = sql`nullif(current_setting('app.tenant_id', true), '')::uuid`;

type Openings = Awaited<ReturnType<typeof matchWaitlist>>;

/** Vence as entradas velhas e devolve os horários que servem e ainda não foram avisados. */
async function findNewOpenings(tx: Tx, now: Date): Promise<Openings> {
  await tx
    .update(waitlistEntries)
    .set({ status: "expired" })
    .where(and(eq(waitlistEntries.status, "waiting"), lte(waitlistEntries.expiresAt, now)));

  const openings = await matchWaitlist(tx, now);
  if (openings.length === 0) return [];

  const offered = await tx
    .select({ entryId: waitlistOffers.entryId, slotStart: waitlistOffers.slotStart })
    .from(waitlistOffers)
    .where(
      inArray(
        waitlistOffers.entryId,
        openings.flatMap((o) => o.entries.map((e) => e.id)),
      ),
    );
  const seen = new Set(offered.map((r) => `${r.entryId}|${r.slotStart.getTime()}`));
  const fresh: Openings = [];
  for (const o of openings) {
    const entries = o.entries.filter((e) => !seen.has(`${e.id}|${o.slotStart.getTime()}`));
    if (entries.length > 0) fresh.push({ ...o, entries });
  }
  return fresh;
}

/**
 * Vários horários novos viram um único push, para não encher a tela. A oferta só é gravada depois que o push chegou a
 * alguém: sem aparelho inscrito ou com falha de envio, a próxima rodada tenta de novo.
 * `only` limita os logins avisados (ausente = todos os aparelhos).
 */
async function sendOpenings(
  tx: Tx,
  port: PushPort,
  fresh: Openings,
  only?: ReadonlySet<string>,
): Promise<PushRun> {
  if (fresh.length === 0) return { sent: 0, removed: 0, failed: 0 };

  const [first] = waitlistAvisos(fresh);
  const result = await sendToAll(
    tx,
    port,
    {
      title: "bubbly",
      body:
        fresh.length === 1
          ? `${first.title}. ${first.hint}`
          : `Abriram ${fresh.length} horários para a lista de espera.`,
      url: `/calendario?d=${fresh[0].date}`,
      tag: "waitlist",
    },
    only,
  );
  if (result.sent > 0) {
    await tx
      .insert(waitlistOffers)
      .values(fresh.flatMap((o) => o.entries.map((e) => ({ tenantId: TENANT, entryId: e.id, slotStart: o.slotStart }))))
      .onConflictDoNothing();
  }
  return result;
}

/** Uma rodada de um estúdio. */
export async function notifyWaitlist(
  tx: Tx,
  port: PushPort,
  now: Date,
  only?: ReadonlySet<string>,
): Promise<PushRun> {
  return sendOpenings(tx, port, await findNewOpenings(tx, now), only);
}

/** Todos os estúdios. Erro de um não para os outros. */
export async function runWaitlist(port: PushPort, now = new Date()): Promise<PushRun> {
  const all = await getDb().select({ id: tenants.id }).from(tenants);
  const total: PushRun = { sent: 0, removed: 0, failed: 0 };
  for (const t of all) {
    try {
      // A equipe é lida fora de `withTenant` e só quando há o que avisar
      const found = await withTenant(t.id, (tx) => findNewOpenings(tx, now));
      if (found.length === 0) continue;
      const members = await membersOf(t.id).catch(() => null);
      // Os horários livres são os da profissional padrão (`loadFreeSlots`): o aviso vai a ela, dona e gerente
      const r = await withTenant(t.id, async (tx) =>
        sendOpenings(
          tx,
          port,
          // Procura de novo: a vaga pode ter sido ocupada enquanto a equipe era lida
          await findNewOpenings(tx, now),
          members?.length ? appointmentRecipients(members, await firstProfessionalId(tx)) : undefined,
        ),
      );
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
