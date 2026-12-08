import { weekdayOf } from "@/features/hours/slots";

/** Quanto tempo a cliente fica na lista antes de vencer. */
export const WAITLIST_DAYS = 30;

export type Shift = "manha" | "tarde" | "noite";

/** Turno de um horário HH:MM: manhã antes das 12h, tarde antes das 18h, noite daí em diante. */
export function shiftOf(time: string): Shift {
  if (time < "12:00") return "manha";
  if (time < "18:00") return "tarde";
  return "noite";
}

/**
 * O horário serve para a entrada? Lista vazia de dias ou de turnos = qualquer um.
 * `date` é YYYY-MM-DD (dia da semana do calendário, 0 = domingo) e `time` é HH:MM.
 */
export function fits(entry: { weekdays: number[]; shifts: string[] }, date: string, time: string): boolean {
  const dayOk = entry.weekdays.length === 0 || entry.weekdays.includes(weekdayOf(date));
  const shiftOk = entry.shifts.length === 0 || entry.shifts.includes(shiftOf(time));
  return dayOk && shiftOk;
}

export const SHIFT_LABEL: Record<Shift, string> = { manha: "Manhã", tarde: "Tarde", noite: "Noite" };
const DAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const SHIFT_PHRASE: Record<Shift, string> = { manha: "de manhã", tarde: "à tarde", noite: "à noite" };

/** Resumo da preferência para a ficha: "qui/sex à tarde"; sem dia nem turno = "qualquer dia e horário". */
export function preferenceText(weekdays: number[], shifts: string[]): string {
  const days = [...weekdays].sort((a, b) => a - b).map((d) => DAY_SHORT[d]).join("/");
  const turns = (["manha", "tarde", "noite"] as const).filter((s) => shifts.includes(s)).map((s) => SHIFT_PHRASE[s]).join(" ou ");
  if (!days && !turns) return "qualquer dia e horário";
  return [days || "qualquer dia", turns].filter(Boolean).join(" ");
}
