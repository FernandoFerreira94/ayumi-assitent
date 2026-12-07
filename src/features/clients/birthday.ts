import { and, isNotNull, isNull } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients } from "@/db/schema";
import { addDays } from "@/lib/dates";
import { birthdayOn } from "./birthday-rules";

export * from "./birthday-rules";

export type UpcomingBirthday = { id: string; name: string; phoneE164: string | null; date: string };

/**
 * Aniversariantes de `from` até `from + days - 1` (datas YYYY-MM-DD, fuso do estúdio), por data e nome.
 * Anonimizadas nunca entram. O salão vem do RLS (`withTenant`). `phoneE164` é null para quem não tem WhatsApp.
 */
export async function listBirthdays(tx: Tx, from: string, days: number): Promise<UpcomingBirthday[]> {
  const rows = await tx
    .select({
      id: clients.id,
      name: clients.name,
      phoneE164: clients.phoneE164,
      day: clients.birthDay,
      month: clients.birthMonth,
    })
    .from(clients)
    .where(and(isNull(clients.anonymizedAt), isNotNull(clients.birthDay), isNotNull(clients.birthMonth)));
  const out: UpcomingBirthday[] = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const today = rows
      .filter((r) => birthdayOn({ day: r.day!, month: r.month! }, date))
      .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    for (const r of today) out.push({ id: r.id, name: r.name, phoneE164: r.phoneE164, date });
  }
  return out;
}
