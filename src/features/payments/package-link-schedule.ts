/** Horários do link de pagamento de pacote: atalhos e validação pelo expediente do salão. */
import { and, asc, eq, gt, inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import { dayBreak, weekdayOf, type Day } from "@/features/hours/slots";
import { addDays, isDateStr, toInstant, todayStr } from "@/lib/dates";
import { LINK_MIN_LEAD_MS } from "./link-schedule";

export type LinkShortcut = { key: "tomorrow" | "first_session"; date: string; time: string; label: string };

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DEFAULT_TIME = "09:00";
/** Procura o primeiro dia aberto até uma semana adiante (todo dia da semana cabe nela). */
const LOOKAHEAD_DAYS = 7;
/** Mesmo filtro de status vivo usado em dashboard/rules.ts (upcoming). */
const LIVE = ["pending_confirmation", "confirmed", "reschedule_requested"] as const;

const hhmm = (t: string) => {
  const h = Number(t.slice(0, 2));
  return t.slice(3) === "00" ? `${h}h` : `${h}h${t.slice(3)}`;
};

const weekdayShort = (date: string) => {
  const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(".", "");
  return wd.charAt(0).toUpperCase() + wd.slice(1);
};

/** Se `time` cai dentro da pausa do dia, pula para o fim dela. */
function afterPause(date: string, day: NonNullable<Day>, time: string): string {
  const pause = dayBreak(date, day);
  const at = toInstant(date, time);
  return pause && at >= pause.startsAt && at < pause.endsAt && day.breakEnd ? day.breakEnd.slice(0, 5) : time;
}

/** Horário do atalho no dia: 09:00 se cabe no expediente, senão a abertura; dentro da pausa vai para o fim dela. */
const shortcutTime = (date: string, day: NonNullable<Day>, preferred: string) =>
  afterPause(date, day, day.opens > preferred || day.closes <= preferred ? day.opens : preferred);

/**
 * Atalhos do formulário: "Amanhã 9h" (ou o primeiro dia aberto) e, se a cliente tem sessão marcada, "Na 1ª sessão".
 * Todo atalho passa na mesma regra de checkPackageLinkAt; o que cairia fora do expediente, no passado ou a menos de
 * 15 min de `now` é omitido (ou, no de amanhã, pula para o próximo dia aberto).
 */
export function packageLinkShortcuts(hours: Day[], today: string, firstSession: string | null, now: Date): LinkShortcut[] {
  const out: LinkShortcut[] = [];
  const tomorrow = addDays(today, 1);
  for (let i = 0; i < LOOKAHEAD_DAYS; i++) {
    const date = addDays(tomorrow, i);
    const day = hours[weekdayOf(date)];
    if (!day) continue;
    const time = shortcutTime(date, day, DEFAULT_TIME);
    if (!(checkPackageLinkAt(hours, date, time, now.getTime()) instanceof Date)) continue;
    const label =
      date === tomorrow && time === DEFAULT_TIME ? "Amanhã 9h" : `${date === tomorrow ? "Amanhã" : weekdayShort(date)} ${hhmm(time)}`;
    out.push({ key: "tomorrow", date, time, label });
    break;
  }
  const sessionDay = firstSession ? hours[weekdayOf(firstSession)] : null;
  if (firstSession && sessionDay) {
    const time = afterPause(firstSession, sessionDay, sessionDay.opens);
    if (checkPackageLinkAt(hours, firstSession, time, now.getTime()) instanceof Date)
      out.push({ key: "first_session", date: firstSession, time, label: "Na 1ª sessão" });
  }
  return out;
}

/** Valida o horário escolhido: dentro do expediente (fora da pausa) e com 15 min de antecedência. */
export function checkPackageLinkAt(
  hours: Day[],
  date: string,
  time: string,
  nowMs: number,
): Date | "closed" | "too_soon" | "invalid" {
  // isDateStr aceita 30/02 (o Date vira março): confere que a data volta igual
  if (!isDateStr(date) || !TIME_RE.test(time) || todayStr(toInstant(date, "12:00")) !== date) return "invalid";
  const day = hours[weekdayOf(date)];
  if (!day || time < day.opens || time >= day.closes) return "closed";
  const at = toInstant(date, time);
  const pause = dayBreak(date, day);
  if (pause && at >= pause.startsAt && at < pause.endsAt) return "closed";
  if (at.getTime() < nowMs + LINK_MIN_LEAD_MS) return "too_soon";
  return at;
}

/** Data (YYYY-MM-DD) da próxima sessão viva da cliente, ou null. */
export async function firstBookedDate(tx: Tx, clientId: string, now: Date): Promise<string | null> {
  const [row] = await tx
    .select({ startsAt: appointments.startsAt })
    .from(appointments)
    .where(and(eq(appointments.clientId, clientId), gt(appointments.startsAt, now), inArray(appointments.status, [...LIVE])))
    .orderBy(asc(appointments.startsAt))
    .limit(1);
  return row ? todayStr(row.startsAt) : null;
}
