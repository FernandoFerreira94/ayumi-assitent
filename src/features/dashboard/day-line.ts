// Regras puras da linha do dia da gaveta dos Próximos: a barra, os horários livres, o trilho e os textos de tempo.
import type { Traduz } from "@/i18n/entrada-pt";
import { ptPainel } from "@/i18n/painel-pt";
import { freeGaps, minuteOf, timelineWindow, type Span } from "@/features/appointments/timeline";
import type { Status } from "@/features/appointments/schema";
import { clipToDay } from "@/features/blocks/days";
import { weekdayOf, type Day } from "@/features/hours/slots";
import { todayStr } from "@/lib/dates";

export type LineRow = { id: string; startsAt: Date; endsAt: Date; blockedUntil: Date; status: Status; serviceColor: string | null };
export type DayLine = {
  closed: boolean;
  window: Span;
  items: { id: string; start: number; end: number; color: string; done: boolean }[];
  gaps: Span[];
};

/** `rows` = os atendimentos da agenda mostrada; falta e cancelado não ocupam nem aparecem. */
export function dayLine({ date, rows, blocks, hours, now }: {
  date: string;
  rows: LineRow[];
  blocks: { startsAt: Date; endsAt: Date }[];
  hours: Day;
  now: Date;
}): DayLine {
  const kept = rows.filter((r) => r.status !== "no_show" && r.status !== "cancelled");
  const items = kept.map((r) => ({
    id: r.id,
    ...clipToDay(r, date),
    color: r.serviceColor || "lav",
    done: r.status === "done",
  }));
  const busy: Span[] = [
    ...kept.map((r) => clipToDay({ startsAt: r.startsAt, endsAt: r.blockedUntil }, date)),
    ...blocks.map((b) => clipToDay(b, date)),
  ];
  if (hours?.breakStart && hours.breakEnd) {
    const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    busy.push({ start: toMin(hours.breakStart), end: toMin(hours.breakEnd) });
  }
  // O que já passou não é livre: hoje até agora; dia anterior, inteiro
  const today = todayStr(now);
  if (date <= today) busy.push({ start: 0, end: date === today ? minuteOf(now) : 1440 });
  return { closed: !hours, window: timelineWindow(hours, items), items, gaps: freeGaps(hours, busy) };
}

export type TrailEntry<T> = { kind: "appt"; item: T } | { kind: "free"; gap: Span };

/**
 * "Depois": quem vem e os horários livres entre eles, a partir de `after` (fim da próxima).
 * Sem ninguém depois, entram os livres até o fim do expediente.
 */
export function trail<T extends { startsAt: Date }>(later: T[], gaps: Span[], after: Date): TrailEntry<T>[] {
  const from = minuteOf(after);
  const last = later.length ? minuteOf(later[later.length - 1].startsAt) : Infinity;
  const free = gaps
    .map((g) => ({ start: Math.max(g.start, from), end: g.end }))
    .filter((g) => g.end - g.start >= 30 && g.start < last);
  const entries: { at: number; entry: TrailEntry<T> }[] = [
    ...later.map((item) => ({ at: minuteOf(item.startsAt), entry: { kind: "appt" as const, item } })),
    ...free.map((gap) => ({ at: gap.start, entry: { kind: "free" as const, gap } })),
  ];
  return entries.sort((a, b) => a.at - b.at).map((e) => e.entry);
}

/** Quanto falta para acabar; passou do horário, "agora" (nunca tempo negativo). */
export function leftLabel(end: Date, now: Date, t: Traduz = ptPainel): string {
  const min = Math.round((end.getTime() - now.getTime()) / 60_000);
  if (min <= 0) return t("tempo.agora");
  const h = Math.floor(min / 60);
  const m = min % 60;
  const text = !h ? `${m} min` : m ? `${h}h${String(m).padStart(2, "0")}` : `${h}h`;
  return t(min === 1 || min === 60 ? "tempo.faltaUm" : "tempo.faltam", { tempo: text });
}

export function progressPct(start: Date, end: Date, now: Date): number {
  const total = end.getTime() - start.getTime();
  if (total <= 0) return 100;
  return Math.round(Math.min(100, Math.max(0, ((now.getTime() - start.getTime()) / total) * 100)));
}

const WEEKDAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** "Sáb 26": nome da aba de um dia que não é hoje nem amanhã. */
export const shortDay = (date: string, locale = "pt-BR") => {
  const day =
    locale === "pt-BR"
      ? WEEKDAYS[weekdayOf(date)]
      : new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" })
          .format(new Date(`${date}T12:00:00Z`))
          .replace(".", "")
          .replace(/^./, (c) => c.toUpperCase());
  return `${day} ${Number(date.slice(8))}`;
};
