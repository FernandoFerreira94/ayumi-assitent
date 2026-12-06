/** Agendamento do link de pagamento: a dona escolhe dia e hora; o envio nunca cai no silêncio da noite. */
import { isDateStr, toInstant, todayStr } from "@/lib/dates";
import { nextSendable } from "@/features/reminders/quiet";

/** Horas oferecidas na tela (fuso do estúdio). */
export const LINK_HOURS = ["09:00", "12:00", "18:00"] as const;
/** Antecedência mínima entre agora e o envio agendado. */
export const LINK_MIN_LEAD_MS = 15 * 60_000;

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Lê data+hora do formulário. Vazio (os dois) = sem agendamento (null). Inválido: formato errado, dia antes de hoje,
 * dia igual ou depois do dia do horário, ou instante a menos de 15 min de agora.
 */
export function parseLinkSchedule(
  date: unknown,
  time: unknown,
  appointmentDate: string,
  now: Date,
): Date | null | "invalid" {
  const d = typeof date === "string" ? date.trim() : "";
  const t = typeof time === "string" ? time.trim() : "";
  if (!d && !t) return null;
  if (!isDateStr(d) || !TIME_RE.test(t)) return "invalid";
  if (d < todayStr(now) || d >= appointmentDate) return "invalid";
  const at = toInstant(d, t);
  if (at.getTime() < now.getTime() + LINK_MIN_LEAD_MS) return "invalid";
  return nextSendable(at);
}

/** O agendamento só vale se o dia do link (no fuso do estúdio) for antes do dia do horário. */
export function linkScheduleStillValid(linkAt: Date, startsAt: Date): boolean {
  return todayStr(linkAt) < todayStr(startsAt);
}
