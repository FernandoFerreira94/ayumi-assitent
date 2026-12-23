import "server-only";
// Lado do dono (painel /admin): lê os avisos como dono do banco. Cada função confere o admin de novo.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { requireAdmin } from "@/features/admin/guard";
import { toNotice } from "./core";
import type { PlatformNotice } from "./rules";

export async function listNotices(): Promise<PlatformNotice[]> {
  await requireAdmin();
  const rows = await getDb().execute<Parameters<typeof toNotice>[0]>(
    sql`select id, title, body, tone, ends_at, ended_at, created_at from platform_notices order by created_at desc limit 50`,
  );
  return rows.map(toNotice);
}

/** Quantas pessoas já fecharam cada aviso (para saber se foi visto). */
export async function noticeDismissCounts(): Promise<Record<string, number>> {
  await requireAdmin();
  const rows = await getDb().execute<{ notice_id: string; n: number }>(
    sql`select notice_id, count(*)::int as n from platform_notice_dismissals group by notice_id`,
  );
  return Object.fromEntries(rows.map((r) => [r.notice_id, r.n]));
}
