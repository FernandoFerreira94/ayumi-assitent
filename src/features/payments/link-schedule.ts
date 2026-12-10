/** Agendamento do link de pagamento: a dona escolhe dia e hora; o envio nunca cai no silêncio da noite. */
import { addDays, isDateStr, toInstant, todayStr } from "@/lib/dates";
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

/** Dias em que o link ainda pode sair: de hoje até a véspera do horário (no máximo 14), com a hora ainda a tempo. */
export function linkOptions(today: string, apptDate: string, nowMs: number) {
  const days: string[] = [];
  for (let d = today; d < apptDate && days.length < 14; d = addDays(d, 1)) days.push(d);
  const hoursOf = (day: string) => LINK_HOURS.filter((h) => toInstant(day, h).getTime() >= nowMs + LINK_MIN_LEAD_MS);
  return days.map((day) => ({ day, hours: hoursOf(day) })).filter((o) => o.hours.length > 0);
}

/** "qua, 9/12": dia do link no fuso do estúdio. */
export function linkDayLabel(date: string): string {
  const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(".", "");
  return `${wd}, ${Number(date.slice(8))}/${date.slice(5, 7)}`;
}

/** "qua, 9/12 às 9:00": quando o link sai, para a linha do cartão. */
export function linkWhenLabel(at: Date): string {
  const hhmm = new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "numeric",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(at);
  return `${linkDayLabel(todayStr(at))} às ${hhmm}`;
}

/**
 * Dias em que o link do pacote vendido junto pode sair: de hoje até `last` (inclusive, no máximo 30 dias), só os que
 * ainda têm hora a tempo. O dia do atendimento entra (o link sai no dia, antes ou depois do horário).
 */
export function packageLinkDays(today: string, last: string, nowMs: number) {
  const days: string[] = [];
  for (let d = today; d <= last && days.length < 30; d = addDays(d, 1)) days.push(d);
  const hoursOf = (day: string) => LINK_HOURS.filter((h) => toInstant(day, h).getTime() >= nowMs + LINK_MIN_LEAD_MS);
  return days.map((day) => ({ day, hours: hoursOf(day) })).filter((o) => o.hours.length > 0);
}

/** "qua, 9/12 · 9h": dia e hora do link, curto para linhas e pílulas. */
export const linkShortWhen = (date: string, time: string) =>
  `${linkDayLabel(date)} · ${Number(time.slice(0, 2))}${time.slice(3) === "00" ? "h" : `:${time.slice(3)}`}`;
