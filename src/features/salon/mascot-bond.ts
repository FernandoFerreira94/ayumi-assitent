import "server-only";
import { sql } from "drizzle-orm";
import type { getDb } from "@/db/client";

export type Bond = { days: number; formal: boolean };

/** Conta o dia de uso com o mascote atual da pessoa: no máximo um por dia, mesmo com duas abas. */
export async function touchBond(db: ReturnType<typeof getDb>, userId: string, today: string): Promise<Bond> {
  await db.execute(sql`
    insert into mascot_bonds (user_id, mascot, last_day)
    select user_id, mascot, ${today}::date from memberships where user_id = ${userId} limit 1
    on conflict (user_id, mascot) do update set days = mascot_bonds.days + 1, last_day = excluded.last_day
    where mascot_bonds.last_day < excluded.last_day`);
  const [row] = await db.execute<Bond>(sql`
    select coalesce(b.days, 0) as days, m.mascot_formal as formal from memberships m
    left join mascot_bonds b on b.user_id = m.user_id and b.mascot = m.mascot
    where m.user_id = ${userId} limit 1`);
  return row ?? { days: 0, formal: false };
}
