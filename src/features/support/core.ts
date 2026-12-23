// Lado do salão: roda dentro de withTenant (app_user + RLS), então só vê o que o salão pode ver.
import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import type { PlatformNotice } from "./rules";

type NoticeRow = {
  id: string;
  title: string;
  body: string;
  tone: "info" | "important";
  ends_at: string | Date | null;
  ended_at: string | Date | null;
  created_at: string | Date;
};
export const toNotice = (r: NoticeRow): PlatformNotice => ({
  id: r.id,
  title: r.title,
  body: r.body,
  tone: r.tone,
  endsAt: r.ends_at ? new Date(r.ends_at) : null,
  endedAt: r.ended_at ? new Date(r.ended_at) : null,
  createdAt: new Date(r.created_at),
});

/** Avisos do dono que esta pessoa ainda não fechou (no máximo 3, os mais novos; importante na frente). */
export async function liveNoticesFor(tx: Tx, userId: string): Promise<PlatformNotice[]> {
  const rows = await tx.execute<NoticeRow>(sql`
    select n.id, n.title, n.body, n.tone, n.ends_at, n.ended_at, n.created_at
    from platform_notices n
    where n.ended_at is null and (n.ends_at is null or n.ends_at > now())
      and not exists (select 1 from platform_notice_dismissals d where d.notice_id = n.id and d.user_id = ${userId})
    order by (n.tone = 'important') desc, n.created_at desc
    limit 3`);
  return rows.map(toNotice);
}

export async function dismissNotice(tx: Tx, tenantId: string, userId: string, noticeId: string): Promise<void> {
  await tx.execute(sql`
    insert into platform_notice_dismissals (notice_id, tenant_id, user_id)
    select id, ${tenantId}, ${userId} from platform_notices where id = ${noticeId}
    on conflict do nothing`);
}
