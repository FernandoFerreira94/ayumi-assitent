import { addDays, formatTime, todayStr } from "@/lib/dates";
import { DEFAULT_REMINDER_HOURS, FIRST_MIN_LEAD_HOURS } from "@/features/reminders/core";
import { nextSendable } from "@/features/reminders/quiet";

/** "hoje às 14:32", "amanhã às 10:00", "ontem às 18:00" ou "04/12 às 10:00" (fuso do estabelecimento). */
export function whenLabel(d: Date, now: Date): string {
  const day = todayStr(d);
  const today = todayStr(now);
  const hour = formatTime(d);
  if (day === today) return `hoje às ${hour}`;
  if (day === addDays(today, 1)) return `amanhã às ${hour}`;
  if (day === addDays(today, -1)) return `ontem às ${hour}`;
  const [, m, dd] = day.split("-");
  return `${dd}/${m} às ${hour}`;
}

/**
 * Quando o 1º aviso automático sai (aproximado: o worker roda a cada 5 min). null = não sai sozinho: desligado
 * em Ajustes > Mensagens ou já em cima da hora (menos de 2 h antes, `FIRST_MIN_LEAD_HOURS`).
 */
export function firstReminderAt(startsAt: Date, now: Date, t: { first: boolean; hours: number | null }): Date | null {
  if (!t.first) return null;
  const due = new Date(startsAt.getTime() - (t.hours ?? DEFAULT_REMINDER_HOURS) * 3600_000);
  const at = nextSendable(due > now ? due : now);
  return at.getTime() < startsAt.getTime() - FIRST_MIN_LEAD_HOURS * 3600_000 ? at : null;
}
