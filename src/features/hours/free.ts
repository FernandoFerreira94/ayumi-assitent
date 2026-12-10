import type { Tx } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import { listBlocks } from "@/features/blocks/core";
import { addDays, dayRange } from "@/lib/dates";
import { getHours } from "./core";
import { freeSlots, weekdayOf } from "./slots";

/**
 * Horários livres de `days` dias a partir de `from` (YYYY-MM-DD) para um atendimento de `durationMin`.
 * Fonte única da regra "o que está livre": usada pela página Vagas e por quem precisa oferecer horário.
 * Ocupado = agendamentos não cancelados (com o intervalo depois deles) + bloqueios + pausa do dia.
 * Só devolve dias com pelo menos um horário; horários antes de `now` não entram.
 */
export async function loadFreeSlots(
  tx: Tx,
  args: { from: string; days: number; durationMin: number; now: Date },
): Promise<{ date: string; times: string[] }[]> {
  const { from, days, durationMin, now } = args;
  const range: [Date, Date] = [dayRange(from)[0], dayRange(addDays(from, days - 1))[1]];
  const [appts, blks, week] = await Promise.all([listDay(tx, range), listBlocks(tx, range), getHours(tx)]);
  // o intervalo depois de cada atendimento também ocupa a agenda
  const busy = [...appts.map((a) => ({ startsAt: a.startsAt, endsAt: a.blockedUntil })), ...blks];
  return Array.from({ length: days }, (_, i) => addDays(from, i))
    .map((date) => ({
      date,
      times: freeSlots({ date, day: week[weekdayOf(date)], durationMin, busy, notBefore: now }),
    }))
    .filter((d) => d.times.length > 0);
}
