// Escritas do dono (avisos), como dono do banco. Sem checagem de admin aqui: quem chama
// (admin-actions.ts) já passou pelo requireAdmin. Separado para os testes de banco chamarem direto.
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { noticeEndsAt, type NoticeInput } from "./rules";

export async function insertNotice(input: NoticeInput, userId: string, now = new Date()): Promise<string> {
  const ends = noticeEndsAt(input.days, now);
  const [r] = await getDb().execute<{ id: string }>(sql`
    insert into platform_notices (title, body, tone, ends_at, created_by)
    values (${input.title}, ${input.body}, ${input.tone}, ${ends ? ends.toISOString() : null}, ${userId})
    returning id`);
  return r!.id;
}

export async function endNotice(id: string): Promise<boolean> {
  const r = await getDb().execute<{ id: string }>(
    sql`update platform_notices set ended_at = now() where id = ${id} and ended_at is null returning id`,
  );
  return r.length > 0;
}
