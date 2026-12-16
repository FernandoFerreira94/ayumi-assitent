import type { Tx } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import { addDays, dayRange } from "@/lib/dates";
import { getHours } from "./core";
import { loadFreeSlots } from "./free";
import { weekdayOf } from "./slots";
import { loadTeamFreeSlots, type TeamSlot } from "./team-slots";

export type WeekDay = {
  date: string;
  /** Ninguém da visão trabalha neste dia. */
  off: boolean;
  slots: TeamSlot[];
  /** Atendimentos do dia por profissional (id → quantos), para o "Quem atende?". */
  booked: Record<string, number>;
};

/**
 * Os `days` dias da tela Vagas. `professionalIds` = de quem são as vagas; null = salão de uma agenda só
 * (mesma conta de sempre, sem dizer quem está livre).
 */
export async function loadWeekView(
  tx: Tx,
  args: { from: string; days: number; durationMin: number; now: Date; professionalIds: string[] | null },
): Promise<WeekDay[]> {
  const { professionalIds, ...period } = args;
  const dates = Array.from({ length: period.days }, (_, i) => addDays(period.from, i));
  const range: [Date, Date] = [dayRange(dates[0]!)[0], dayRange(dates[dates.length - 1]!)[1]];
  const [free, weeks, appts] = await Promise.all([
    professionalIds
      ? loadTeamFreeSlots(tx, { ...period, professionalIds })
      : loadFreeSlots(tx, period).then((r) =>
          r.map((d) => ({ date: d.date, slots: d.times.map((time) => ({ time, free: [] as string[] })) })),
        ),
    professionalIds ? Promise.all(professionalIds.map((id) => getHours(tx, id))) : getHours(tx).then((w) => [w]),
    professionalIds && professionalIds.length > 1 ? listDay(tx, range) : Promise.resolve([]),
  ]);

  return dates.map((date) => {
    const [start, end] = dayRange(date);
    const booked: Record<string, number> = {};
    for (const a of appts)
      if (a.startsAt >= start && a.startsAt < end && a.professionalId)
        booked[a.professionalId] = (booked[a.professionalId] ?? 0) + 1;
    return {
      date,
      off: weeks.every((w) => !w[weekdayOf(date)]),
      slots: free.find((d) => d.date === date)?.slots ?? [],
      booked,
    };
  });
}
