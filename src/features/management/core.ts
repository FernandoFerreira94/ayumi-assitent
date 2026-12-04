// Regras puras da Gestão: sem banco, sem I/O. Datas no fuso do estúdio (America/Sao_Paulo).
import { type Day, weekdayOf } from "@/features/hours/slots";
import { addDays, todayStr, toInstant } from "@/lib/dates";

export type Shift = "manha" | "tarde" | "noite";
export type Interval = { start: Date; end: Date };
export type ShiftCell = { weekday: number; shift: Shift; open: number; booked: number };
export type FreeSlotsTip = { weekdays: number[]; shift: Shift };

const MINUTE = 60_000;
const TZ = "America/Sao_Paulo";

/** Turno de um instante pela hora local: manhã < 12h, tarde 12h–18h, noite ≥ 18h. */
export function shiftOf(at: Date): Shift {
  const hour =
    Number(new Intl.DateTimeFormat("en-US", { timeZone: TZ, hour: "numeric", hour12: false }).format(at)) % 24;
  return hour < 12 ? "manha" : hour < 18 ? "tarde" : "noite";
}

/** Trechos de expediente de um dia (a pausa divide o dia em dois). */
function workIntervals(date: string, day: Day): Interval[] {
  if (!day) return [];
  const opens = toInstant(date, day.opens);
  const closes = toInstant(date, day.closes);
  if (!day.breakStart || !day.breakEnd) return [{ start: opens, end: closes }];
  return [
    { start: opens, end: toInstant(date, day.breakStart) },
    { start: toInstant(date, day.breakEnd), end: closes },
  ];
}

/** Une bloqueios sobrepostos para que a sobreposição seja descontada uma vez só. */
function mergeIntervals(list: Interval[]): Interval[] {
  const sorted = list.filter((i) => i.end > i.start).sort((a, b) => a.start.getTime() - b.start.getTime());
  const out: Interval[] = [];
  for (const i of sorted) {
    const last = out.at(-1);
    if (last && i.start <= last.end) {
      if (i.end > last.end) last.end = i.end;
    } else out.push({ start: i.start, end: i.end });
  }
  return out;
}

const overlapMs = (a: Interval, b: Interval) =>
  Math.max(0, Math.min(a.end.getTime(), b.end.getTime()) - Math.max(a.start.getTime(), b.start.getTime()));

/**
 * Minutos de expediente (pausa já descontada) dentro de `[from, min(to, now))`, menos os bloqueios.
 * O que ainda não aconteceu não conta: ocupação mede o que já podia ter sido agendado e não foi.
 */
export function openMinutes(hours: Day[], blocks: Interval[], [from, to]: [Date, Date], now: Date): number {
  const end = new Date(Math.min(to.getTime(), now.getTime()));
  if (end <= from) return 0;
  const window: Interval = { start: from, end };
  const merged = mergeIntervals(blocks);
  const lastDate = todayStr(new Date(end.getTime() - 1));
  let ms = 0;
  for (let date = todayStr(from); date <= lastDate; date = addDays(date, 1)) {
    for (const work of workIntervals(date, hours[weekdayOf(date)] ?? null)) {
      const start = new Date(Math.max(work.start.getTime(), window.start.getTime()));
      const stop = new Date(Math.min(work.end.getTime(), window.end.getTime()));
      if (stop <= start) continue;
      const slice = { start, end: stop };
      // Trechos de expediente não se sobrepõem e os bloqueios já estão unidos: subtrair é exato
      ms += slice.end.getTime() - slice.start.getTime() - merged.reduce((sum, b) => sum + overlapMs(slice, b), 0);
    }
  }
  return Math.round(ms / MINUTE);
}

/** Ocupação em %; null quando não houve expediente (sem divisão por zero, nunca 100% falso). */
export function occupancy(bookedMinutes: number, openMinutes: number): number | null {
  if (openMinutes <= 0) return null;
  return Math.min(100, Math.round((bookedMinutes * 100) / openMinutes));
}

/** Faltas sobre atendimentos encerrados (concluídos + faltas); null sem nenhum. */
export function noShowRate(done: number, noShow: number): number | null {
  const total = done + noShow;
  if (total <= 0) return null;
  return Math.round((noShow * 100) / total);
}

/**
 * Dica de sobra de horário: as duas células (dia × turno) menos ocupadas, só com expediente.
 * Só há dica se a pior estiver abaixo de 50%. Se a segunda também estiver abaixo de 50% e for do
 * mesmo turno, a dica junta os dois dias; senão fica só a pior.
 */
export function freeSlotsTip(cells: ShiftCell[]): FreeSlotsTip | null {
  const rate = (c: ShiftCell) => c.booked / c.open;
  const ranked = cells.filter((c) => c.open > 0).sort((a, b) => rate(a) - rate(b) || a.weekday - b.weekday);
  const [worst, second] = ranked;
  if (!worst || rate(worst) >= 0.5) return null;
  if (second && second.shift === worst.shift && rate(second) < 0.5) {
    return { weekdays: [worst.weekday, second.weekday].sort((a, b) => a - b), shift: worst.shift };
  }
  return { weekdays: [worst.weekday], shift: worst.shift };
}

// Índice 0 = domingo, como em `weekdayOf` e em `working_hours.weekday`
const WEEKDAY_ABBR = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const SHIFT_LABEL: Record<Shift, string> = { manha: "de manhã", tarde: "à tarde", noite: "à noite" };

/** "ter e qua de manhã", "qui à noite". */
export function tipLabel(tip: FreeSlotsTip): string {
  const days = tip.weekdays.map((d) => WEEKDAY_ABBR[d]).join(" e ");
  return `${days} ${SHIFT_LABEL[tip.shift]}`;
}

export type SettlementSide = "a pagar" | "a receber";

/**
 * Acerto do período, sem sinal: o valor (centavos) e o lado ("a pagar" a ela, "a receber" dela). Sem acerto (null)
 * quando não há saldo; saldo zero ou sem direção: valor sem lado. Usado na planilha e na lista da Gestão.
 */
export function settlementOf(
  balanceCents: number | null,
  direction: "pay_professional" | "receive_from_professional" | null,
): { cents: number; side: SettlementSide | null } | null {
  if (balanceCents == null) return null;
  const side = balanceCents === 0 || !direction ? null : direction === "pay_professional" ? "a pagar" : "a receber";
  return { cents: Math.abs(balanceCents), side };
}

/** O que o PDF e a planilha trazem: sem a comissão ligada, nada de dinheiro. */
export const exportSubtitle = (seeMoney: boolean) =>
  seeMoney ? "Atendimentos e comissões de cada profissional." : "Atendimentos, ocupação e faltas de cada profissional.";
