import { eq, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { contactShares } from "@/db/schema";
import { REQUEST_EVERY_DAYS, type ShareStatus } from "./share-rules";

/** Estado do compartilhamento de cada profissional. O salão vem do RLS (`withTenant`). */

export type Share = {
  status: ShareStatus;
  importedCount: number;
  requestedAt: Date | null;
  decidedAt: Date | null;
  lastImportAt: Date | null;
};

const tenantId = sql<string>`current_setting('app.tenant_id')::uuid`;
const key = [contactShares.tenantId, contactShares.professionalId];

export async function shareOf(tx: Tx, professionalId: string): Promise<Share> {
  const [row] = await tx.select().from(contactShares).where(eq(contactShares.professionalId, professionalId));
  return {
    status: row?.status ?? "none",
    importedCount: row?.importedCount ?? 0,
    requestedAt: row?.requestedAt ?? null,
    decidedAt: row?.decidedAt ?? null,
    lastImportAt: row?.lastImportAt ?? null,
  };
}

/** false = já houve um pedido nesta semana (conferido no próprio UPDATE: dois toques não geram dois avisos). */
export async function markRequested(tx: Tx, professionalId: string, userId: string, now: Date): Promise<boolean> {
  const set = { status: "requested" as const, requestedAt: now, requestedBy: userId };
  const limit = new Date(now.getTime() - REQUEST_EVERY_DAYS * 86_400_000).toISOString();
  const rows = await tx
    .insert(contactShares)
    .values({ tenantId, professionalId, ...set })
    .onConflictDoUpdate({
      target: key,
      set,
      setWhere: sql`${contactShares.requestedAt} is null or ${contactShares.requestedAt} <= ${limit}::timestamptz`,
    })
    .returning({ id: contactShares.id });
  return rows.length > 0;
}

/** Todas as profissionais do salão que já têm registro (folha da Equipe). */
export async function shareSummaries(tx: Tx): Promise<Map<string, Share>> {
  const rows = await tx.select().from(contactShares);
  return new Map(rows.map((r) => [r.professionalId, r]));
}

export async function markDecision(tx: Tx, professionalId: string, status: "declined" | "stopped", now: Date) {
  const set = { status, decidedAt: now };
  await tx
    .insert(contactShares)
    .values({ tenantId, professionalId, ...set })
    .onConflictDoUpdate({ target: key, set });
}

/** Ela trouxe contatos: soma os criados e passa a compartilhar. */
export async function recordImport(tx: Tx, professionalId: string, created: number, now: Date) {
  const set = { status: "shared" as const, decidedAt: now, lastImportAt: now };
  await tx
    .insert(contactShares)
    .values({ tenantId, professionalId, importedCount: created, ...set })
    .onConflictDoUpdate({
      target: key,
      set: { ...set, importedCount: sql`${contactShares.importedCount} + ${created}` },
    });
}
