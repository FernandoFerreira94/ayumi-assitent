import { addDays, todayStr, toInstant } from "@/lib/dates";

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

/** "hoje", "amanhã", "ontem" ou "qui 24/12". */
export function dayLabel(date: string, now: Date): string {
  const today = todayStr(now);
  if (date === today) return "hoje";
  if (date === addDays(today, 1)) return "amanhã";
  if (date === addDays(today, -1)) return "ontem";
  const [, month, day] = date.split("-");
  return `${WEEKDAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${day}/${month}`;
}

/** "09:00" vira "9h"; "14:30" vira "14h30". */
export function hourLabel(time: string): string {
  const [h, m] = time.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
}

/** "amanhã, 15h". */
export const slotLabel = (date: string, time: string, now: Date) => `${dayLabel(date, now)}, ${hourLabel(time)}`;

/** O horário ainda vai acontecer (só então há o que avisar ao cliente). */
export const isFuture = (date: string, time: string) => toInstant(date, time).getTime() > Date.now();
