import type { Tx } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import { listBlocks } from "@/features/blocks/core";
import { addDays, dayRange } from "@/lib/dates";
import { getHours } from "./core";
import { freeSlots, weekdayOf, type Busy, type Day } from "./slots";

export type ProBusy = { id: string; day: Day; busy: Busy[] };
export type TeamSlot = { time: string; free: string[] };

/**
 * União dos horários livres de um dia: cada horário diz quem está livre (na ordem de `pros`).
 * Só entram horários com pelo menos uma livre. A regra de "livre" é a mesma de `freeSlots`.
 */
export function teamFreeSlots(args: {
  date: string;
  durationMin: number;
  notBefore?: Date;
  pros: ProBusy[];
}): TeamSlot[] {
  const { date, durationMin, notBefore, pros } = args;
  const byTime = new Map<string, string[]>();
  for (const p of pros)
    for (const time of freeSlots({ date, day: p.day, durationMin, busy: p.busy, notBefore }))
      byTime.set(time, [...(byTime.get(time) ?? []), p.id]);
  return [...byTime].map(([time, free]) => ({ time, free })).sort((a, b) => a.time.localeCompare(b.time));
}

/**
 * `teamFreeSlots` de `days` dias a partir de `from`, lendo o banco: expediente, atendimentos e bloqueios de cada
 * profissional (bloqueio sem profissional vale para todas). Só devolve dias com vaga.
 */
export async function loadTeamFreeSlots(
  tx: Tx,
  args: { from: string; days: number; durationMin: number; now: Date; professionalIds: string[] },
): Promise<{ date: string; slots: TeamSlot[] }[]> {
  const { from, days, durationMin, now, professionalIds } = args;
  const range: [Date, Date] = [dayRange(from)[0], dayRange(addDays(from, days - 1))[1]];
  // uma leitura do período para a equipe toda; a separação por profissional é em memória
  const [appts, blks, weeks] = await Promise.all([
    listDay(tx, range),
    listBlocks(tx, range),
    Promise.all(professionalIds.map((id) => getHours(tx, id))),
  ]);
  const pros = professionalIds.map((id, i) => ({
    id,
    week: weeks[i]!,
    busy: [
      // o intervalo depois de cada atendimento também ocupa a agenda
      ...appts.filter((a) => a.professionalId === id).map((a) => ({ startsAt: a.startsAt, endsAt: a.blockedUntil })),
      ...blks.filter((b) => b.professionalId === null || b.professionalId === id),
    ],
  }));
  return Array.from({ length: days }, (_, i) => addDays(from, i))
    .map((date) => ({
      date,
      slots: teamFreeSlots({
        date,
        durationMin,
        notBefore: now,
        pros: pros.map((p) => ({ id: p.id, day: p.week[weekdayOf(date)] ?? null, busy: p.busy })),
      }),
    }))
    .filter((d) => d.slots.length > 0);
}
