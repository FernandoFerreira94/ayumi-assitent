import type { DatePref } from "@/features/messaging/date-pref";
import { PERIOD_WINDOW } from "@/features/messaging/date-pref";
import { addDays } from "@/lib/dates";

/** Horário sugerido para remarcar. `exact` = bate com o dia e o horário que a cliente pediu. */
export type SlotOption = { date: string; time: string; exact: boolean };

const toMin = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Dias olhados em volta do pedido: 3 antes e 7 depois, nunca antes de hoje. */
export function candidateDays(anchor: string, today: string): string[] {
  const out: string[] = [];
  for (let n = -3; n <= 7; n++) {
    const d = addDays(anchor, n);
    if (d >= today) out.push(d);
  }
  return out;
}

/**
 * Escolhe até `limit` horários livres perto do pedido, tentando manter o horário já agendado.
 * Dia âncora = o dia pedido (ou o dia original). Horário alvo = o pedido; sem ele, o horário original
 * (se cair no período pedido) ou o início do período. Nota = distância em dias × 60 + diferença em minutos;
 * fora do período pedido custa +240. No máximo 2 por dia, para a responsável ver dias diferentes.
 * Vem na ordem da nota: o 1º é o mais perto do pedido.
 */
export function pickRescheduleOptions(args: {
  days: { date: string; slots: string[] }[];
  pref: DatePref | null;
  original: { date: string; time: string };
  limit?: number;
}): SlotOption[] {
  const { days, pref, original, limit = 4 } = args;
  const anchor = pref?.date ?? original.date;
  const win = pref?.period ? PERIOD_WINDOW[pref.period].map(toMin) : null;
  const origMin = toMin(original.time);
  const target = pref?.time
    ? toMin(pref.time)
    : win && (origMin < win[0] || origMin >= win[1])
      ? win[0]
      : origMin;
  const dayNum = (d: string) => Date.parse(`${d}T12:00:00Z`) / 86_400_000;
  const scored = days.flatMap(({ date, slots }) =>
    slots
      .filter((time) => !(date === original.date && time === original.time))
      .map((time) => {
        const m = toMin(time);
        const outside = win && (m < win[0] || m >= win[1]) ? 240 : 0;
        const score = Math.abs(dayNum(date) - dayNum(anchor)) * 60 + Math.abs(m - target) + outside;
        return { date, time, score };
      }),
  );
  scored.sort((a, b) => a.score - b.score || a.date.localeCompare(b.date) || a.time.localeCompare(b.time));
  const perDay = new Map<string, number>();
  const out: SlotOption[] = [];
  for (const s of scored) {
    if (out.length >= limit) break;
    const n = perDay.get(s.date) ?? 0;
    if (n >= 2) continue;
    perDay.set(s.date, n + 1);
    out.push({ date: s.date, time: s.time, exact: !!pref?.date && s.date === pref.date && s.time === toHH(target) });
  }
  return out;
}

const toHH = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
