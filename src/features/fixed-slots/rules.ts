import { dayBreak, weekdayOf, type Busy, type Day } from "@/features/hours/slots";
import { addDays, toInstant } from "@/lib/dates";

/** Regras puras do horário fixo (rodam no navegador e no servidor). Datas sempre YYYY-MM-DD do estúdio. */

export type FixedRule = { weekday: number; time: string; everyWeeks: 1 | 2 | 4; startsOn: string };
export type DateCheck = "free" | "busy" | "blocked" | "closed" | "holiday";

/** Quantos dias à frente o robô mantém marcados. */
export const WINDOW_DAYS = 28;
export const PREVIEW_COUNT = 3;

/** Primeira data da série (ela define a fase de "a cada 2/4 semanas"). */
const anchor = (rule: FixedRule) => addDays(rule.startsOn, (rule.weekday - weekdayOf(rule.startsOn) + 7) % 7);

function* series(rule: FixedRule, from: string) {
  for (let d = anchor(rule); ; d = addDays(d, 7 * rule.everyWeeks)) if (d >= from) yield d;
}

export function nextDates(rule: FixedRule, from: string, until: string): string[] {
  const out: string[] = [];
  for (const d of series(rule, from)) {
    if (d > until) break;
    out.push(d);
  }
  return out;
}

export function firstDates(rule: FixedRule, from: string, count: number): string[] {
  const out: string[] = [];
  for (const d of series(rule, from)) {
    if (out.length >= count) break;
    out.push(d);
  }
  return out;
}

export function checkDate(a: {
  date: string;
  time: string;
  durationMin: number;
  day: Day;
  busy: Busy[];
  blocks: Busy[];
  holidays: string[];
}): DateCheck {
  const { date, day } = a;
  if (!day) return "closed";
  const start = toInstant(date, a.time);
  const end = new Date(start.getTime() + a.durationMin * 60_000);
  const crosses = (b: Busy) => start < b.endsAt && end > b.startsAt;
  const pause = dayBreak(date, day);
  if (start < toInstant(date, day.opens) || end > toInstant(date, day.closes) || (pause && crosses(pause)))
    return "closed";
  if (a.blocks.some(crosses)) return "blocked";
  if (a.busy.some(crosses)) return "busy";
  return a.holidays.includes(date) ? "holiday" : "free";
}

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

export function fixedLabel(rule: Pick<FixedRule, "weekday" | "time" | "everyWeeks">): string {
  const day = WEEKDAYS[rule.weekday]!;
  if (rule.everyWeeks > 1) return `a cada ${rule.everyWeeks} semanas, ${day}, ${rule.time}`;
  const every = rule.weekday === 0 || rule.weekday === 6 ? "todo" : "toda";
  return `${every} ${day}, ${rule.time}`;
}

const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const list = new Intl.ListFormat("pt-BR", { style: "long", type: "conjunction" });

/** Mensagem única ao cliente. Sem `label` = "Agendar todas agora". */
export function fixedScheduleText(a: {
  clientFirstName: string;
  label: string | null;
  service: string;
  dates: string[];
}): string {
  const first = a.label
    ? `Seu horário fixo ficou ${a.label} (${a.service}).`
    : `Suas sessões de ${a.service} ficaram marcadas:`;
  return `Oi, ${a.clientFirstName}! ${first}\nPróximas: ${list.format(a.dates.map(dayMonth))}.\nEu te lembro um dia antes de cada uma.`;
}
