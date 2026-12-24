import { addDays } from "@/lib/dates";
import type { ServiceColor } from "@/features/services/catalog";
import { weekdayOf, type Day } from "@/features/hours/slots";
import { hhmm, type Span } from "./timeline";

/** Passo do arraste, das bolinhas e das setas do teclado. */
export const SNAP_MIN = 15;
/** A grade mostra 06h–23h (mesma faixa que o expediente aceita); atendimento fora disso estica a janela. */
const GRID_START = 6 * 60;
const GRID_END = 23 * 60;

export const snap = (m: number) => Math.round(m / SNAP_MIN) * SNAP_MIN;

export function gridWindow(spans: Span[]): Span {
  const start = Math.min(GRID_START, ...spans.map((s) => s.start));
  const end = Math.max(GRID_END, ...spans.map((s) => s.end));
  return { start: Math.floor(start / 60) * 60, end: Math.ceil(end / 60) * 60 };
}

/** Domingo a sábado da semana que contém `date`. */
export function weekOf(date: string): string[] {
  const sunday = addDays(date, -weekdayOf(date));
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
}

type Placed = Span & { id: string };

/**
 * Coluna de cada bloco quando eles se sobrepõem, como no Calendário do iPhone:
 * cada grupo de blocos encadeados divide a largura pelo número de colunas que precisou.
 */
export function layoutColumns(spans: Placed[]): Map<string, { col: number; cols: number }> {
  const sorted = [...spans].sort((a, b) => a.start - b.start || b.end - a.end);
  const out = new Map<string, { col: number; cols: number }>();
  let group: Placed[] = [];
  let colEnds: number[] = [];
  let groupEnd = -1;
  const flush = () => {
    for (const s of group) out.get(s.id)!.cols = colEnds.length;
    group = [];
    colEnds = [];
  };
  for (const s of sorted) {
    if (s.start >= groupEnd && group.length) flush();
    let col = colEnds.findIndex((end) => end <= s.start);
    if (col < 0) col = colEnds.push(0) - 1;
    colEnds[col] = s.end;
    out.set(s.id, { col, cols: 0 });
    group.push(s);
    groupEnd = Math.max(groupEnd, s.end);
  }
  flush();
  return out;
}

/** Posição de um bloco no dia em colunas: `pro` é a coluna da profissional; `col`/`cols`, a subcoluna dentro dela. */
export type ProPlace = { pro: number; col: number; cols: number; all?: true };

/**
 * Colunas do dia em equipe. Sem `professionalId` é do salão todo (bloqueio geral, pausa): ocupa todas (`all`).
 * Quem tem atendimento e não está em `proIds` (desativada) ganha coluna no fim, para o card não sumir.
 */
export function professionalColumns(
  spans: (Placed & { professionalId?: string | null })[],
  proIds: string[],
): { cols: string[]; place: Map<string, ProPlace> } {
  const cols = [...proIds];
  const byPro = new Map<string, Placed[]>();
  const place = new Map<string, ProPlace>();
  for (const s of spans) {
    if (!s.professionalId) {
      place.set(s.id, { pro: 0, col: 0, cols: 1, all: true });
      continue;
    }
    if (!cols.includes(s.professionalId)) cols.push(s.professionalId);
    const own = byPro.get(s.professionalId);
    if (own) own.push(s);
    else byPro.set(s.professionalId, [s]);
  }
  for (const [id, own] of byPro) {
    const pro = cols.indexOf(id);
    for (const [spanId, at] of layoutColumns(own)) place.set(spanId, { pro, ...at });
  }
  return { cols, place };
}

/** Bolinhas do dia na semana e no mês: a cor de cada profissional com atendimento, na ordem de `colorOf`. */
export function dayDots(rows: { professionalId: string | null }[], colorOf: Map<string, ServiceColor>, max = 4): ServiceColor[] {
  const busy = new Set(rows.map((r) => r.professionalId));
  return [...new Set([...colorOf].filter(([id]) => busy.has(id)).map(([, color]) => color))].slice(0, max);
}

/** `professionalId`: de quem é (null/ausente = do salão todo, como bloqueio geral e pausa). */
export type Occupant = Span & { id: string; kind: "appointment" | "block"; label: string; professionalId?: string | null };

/**
 * Motivo para não aceitar `span` no dia (choca com atendimento ou bloqueio), ou null se cabe.
 * Fora do expediente não impede mais: é só um aviso (`outsideHours`).
 * O servidor confere de novo (sobreposição e bloqueio); aqui é para o bloco ficar vermelho na hora.
 * `span.professionalId` (agenda em "Todas"): só choca com o que é da mesma profissional ou do salão todo,
 * como no servidor. Sem ele (ou num salão de uma profissional só) tudo conta, como antes.
 */
export function conflictReason(span: Placed & { professionalId?: string | null }, others: Occupant[]): string | null {
  const mine = (o: Occupant) => !span.professionalId || !o.professionalId || o.professionalId === span.professionalId;
  const hit = others.find((o) => o.id !== span.id && mine(o) && span.start < o.end && o.start < span.end);
  if (!hit) return null;
  if (hit.kind === "block") return `Choca com ${hit.label ? hit.label.toLowerCase() : "o bloqueio"}`;
  return `Choca com ${hit.label.trim().split(/\s+/)[0]} às ${hhmm(hit.start)}`;
}

/**
 * Ocupados para esticar um atendimento pela bolinha de baixo: sem os bloqueios que já o cobriam (dia bloqueado com
 * cliente marcado), como no servidor (`overlapsBlock` com `held`).
 */
export const withoutHeld = (others: Occupant[], from: Span) =>
  others.filter((o) => o.kind !== "block" || o.end <= from.start || o.start >= from.end);

/** Texto do aviso quando o horário cai fora do expediente (pode agendar mesmo assim). */
export const OUTSIDE_HOURS = "Esse horário está fora do expediente";

/** O horário (ou parte dele) cai fora do expediente; `hours` null = salão fechado nesse dia. */
export const outsideHours = (span: Span, hours: Span | null) =>
  !hours || span.start < hours.start || span.end > hours.end;

/**
 * Agenda em "Todas" (2+ profissionais): o horário só é fora do expediente se fica fora do de todas.
 * `shifts`: o expediente do dia de cada profissional (null = folga). Fora = nenhuma cobre o horário inteiro.
 */
export const outsideAllHours = (span: Span, shifts: (Span | null)[]) => shifts.every((h) => outsideHours(span, h));

const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const toHHmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/**
 * Expediente do salão em "Todas" a partir da semana de cada profissional: por dia, do primeiro começo ao
 * último fim (fechado só se todas folgam). Pausa: só a que todas as que trabalham no dia têm em comum.
 * Serve para a grade (faixa fechada, "Salão fechado", pausa fixa); o aviso de fora usa `outsideAllHours`.
 */
export function teamWeek(weeks: Day[][]): Day[] {
  if (weeks.length === 1) return weeks[0]!;
  return Array.from({ length: 7 }, (_, wd) => {
    const open = weeks.map((w) => w[wd] ?? null).filter((d): d is NonNullable<Day> => !!d);
    if (!open.length) return null;
    const opens = toHHmm(Math.min(...open.map((d) => toMin(d.opens))));
    const closes = toHHmm(Math.max(...open.map((d) => toMin(d.closes))));
    const breaks = open.map(breakSpan);
    if (breaks.some((b) => !b)) return { opens, closes };
    const start = Math.max(...breaks.map((b) => b!.start));
    const end = Math.min(...breaks.map((b) => b!.end));
    return start < end ? { opens, closes, breakStart: toHHmm(start), breakEnd: toHHmm(end) } : { opens, closes };
  });
}

/** Pausa fixa do dia em minutos; null = sem pausa (ou salão fechado). */
export const breakSpan = (day: Day): Span | null =>
  day?.breakStart && day.breakEnd ? { start: toMin(day.breakStart), end: toMin(day.breakEnd) } : null;

/** Id da pausa fixa na lista de ocupados da linha do dia. */
export const PAUSE_ID = "pausa";

/**
 * Pausa do dia (ex.: almoço) que o horário invade, ou null. Encostar não conta: terminar às 12:00
 * com pausa das 12:00 às 13:00 não avisa. É só aviso; dá para agendar ou mover mesmo assim.
 */
export const pauseHit = (span: Span, pause: Span | null): Span | null =>
  pause && span.start < pause.end && pause.start < span.end ? pause : null;

/**
 * Pausa invadida por um atendimento que começa em `date` às `time` e dura `minutes`
 * (soma de todos os serviços; 0 = serviço ainda não escolhido, conta só o começo).
 */
export function pauseOverlap(args: { date: string; time: string; minutes: number; week: Day[] | null | undefined }) {
  const { date, time, minutes, week } = args;
  if (!week || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return null;
  const start = toMin(time);
  return pauseHit({ start, end: start + Math.max(minutes, 1) }, breakSpan(week[weekdayOf(date)] ?? null));
}

/** Texto do aviso de pausa: "Esse horário pega sua pausa (12:00 às 13:00)". */
export const pauseWarning = (p: Span) => `Esse horário pega sua pausa (${hhmm(p.start)} às ${hhmm(p.end)})`;

/** Expediente do dia em minutos; null = salão fechado. */
export const daySpan = (day: Day): Span | null => (day ? { start: toMin(day.opens), end: toMin(day.closes) } : null);

/**
 * Primeiro começo livre para `len` minutos a partir de `from` (o botão "Agendar"),
 * de 15 em 15. Null se o salão está fechado ou o dia não tem esse tempo livre.
 */
export function nextFree(
  from: number,
  len: number,
  hours: Span | null,
  others: Occupant[],
  professionalId?: string,
): number | null {
  if (!hours) return null;
  for (let s = Math.max(hours.start, Math.ceil(from / 30) * 30); s + len <= hours.end; s += SNAP_MIN) {
    if (!conflictReason({ id: "", start: s, end: s + len, professionalId }, others)) return s;
  }
  return null;
}

export type DragMode = "move" | "top" | "bottom";

/** Novo começo e fim depois de arrastar `deltaMin`, presos à janela e com no mínimo 15 min. */
export function dragSpan(mode: DragMode, from: Span, deltaMin: number, win: Span): Span {
  const len = from.end - from.start;
  if (mode === "move") {
    const start = Math.max(win.start, Math.min(win.end - len, snap(from.start + deltaMin)));
    return { start, end: start + len };
  }
  if (mode === "bottom") {
    return { start: from.start, end: Math.max(from.start + SNAP_MIN, Math.min(win.end, snap(from.end + deltaMin))) };
  }
  return { start: Math.max(win.start, Math.min(from.end - SNAP_MIN, snap(from.start + deltaMin))), end: from.end };
}
