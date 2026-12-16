import type { Status } from "@/features/appointments/schema";
import { todayStr } from "@/lib/dates";

/** Atendimento que ainda vai acontecer (ou está acontecendo): não concluído, sem falta, sem cancelamento. */
const OPEN: Status[] = ["pending_confirmation", "confirmed", "reschedule_requested"];

type Row = { startsAt: Date; endsAt: Date; status: Status };

/**
 * Próxima cliente do Painel: a que está sendo atendida agora (começou e ainda não acabou) ou a próxima do dia.
 * Em outro dia (`now` = começo do dia), é a primeira do dia.
 */
export function pickNext<T extends Row>(rows: T[], now: Date): { row: T; current: boolean; after: T | null } | null {
  const open = rows.filter((r) => OPEN.includes(r.status) && r.endsAt > now);
  const row = open[0];
  if (!row) return null;
  return { row, current: row.startsAt <= now, after: open[1] ?? null };
}

/**
 * Gaveta dos Próximos: `count` = quem ainda vai ser atendida hoje (em andamento conta);
 * `later` = essas mesmas sem a próxima (já mostrada em destaque), na ordem, até `max`.
 */
export function upcoming<T extends Row & { id: string }>(rows: T[], now: Date, nextId: string | null, max = 5): { count: number; later: T[] } {
  const open = rows.filter((r) => OPEN.includes(r.status) && r.endsAt > now);
  return { count: open.length, later: open.filter((r) => r.id !== nextId).slice(0, max) };
}

export type ProChoice = { id: string; label: string; color: string | null };

/**
 * Gaveta dos Próximos no Empresa: um grupo por profissional, na ordem de `pros` (inclusive quem não tem
 * ninguém hoje, com count 0), cada um com a próxima dela (em atendimento ou a seguinte) e até `max` depois.
 */
export function groupUpcoming<T extends Row & { id: string; professionalId: string }>(
  rows: T[],
  now: Date,
  pros: ProChoice[],
  max = 3,
): { professionalId: string; label: string; color: string | null; count: number; next: { row: T; current: boolean } | null; later: T[] }[] {
  return pros.map((p) => {
    const own = rows.filter((r) => r.professionalId === p.id);
    const picked = pickNext(own, now);
    const { count, later } = upcoming(own, now, picked?.row.id ?? null, max);
    return {
      professionalId: p.id,
      label: p.label,
      color: p.color,
      count,
      next: picked ? { row: picked.row, current: picked.current } : null,
      later,
    };
  });
}

/**
 * Aviso "N atendimentos às HH:MM": 2+ profissionais com a próxima (ainda não começada) no mesmo minuto.
 * Quem já está em atendimento não conta. Com mais de um empate, vale o mais cedo.
 */
export function sameTimeNext(groups: { next: { row: { startsAt: Date }; current: boolean } | null }[]): { time: Date; count: number } | null {
  const byMinute = new Map<number, number>();
  for (const g of groups) {
    if (!g.next || g.next.current) continue;
    const minute = Math.floor(g.next.row.startsAt.getTime() / 60_000);
    byMinute.set(minute, (byMinute.get(minute) ?? 0) + 1);
  }
  const ties = [...byMinute].filter(([, n]) => n >= 2).sort(([a], [b]) => a - b);
  if (!ties.length) return null;
  const [minute, count] = ties[0];
  return { time: new Date(minute * 60_000), count };
}

/** Amanhã na gaveta: os atendimentos abertos do dia, na ordem, até `max`. */
export function openOfDay<T extends Row>(rows: T[], max = 8): T[] {
  return rows.filter((r) => OPEN.includes(r.status)).slice(0, max);
}

/** "em 20 min", "em 2h05", "agora"; null quando já começou. */
export function untilLabel(start: Date, now: Date): string {
  const min = Math.round((start.getTime() - now.getTime()) / 60_000);
  if (min <= 0) return "agora";
  if (min < 60) return `em ${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `em ${h}h${String(m).padStart(2, "0")}` : `em ${h}h`;
}

/** Confirmações do dia: dos que ainda vão acontecer ou já foram, quantos a cliente confirmou. */
export function confirmations(rows: { status: Status }[]) {
  const counted = rows.filter((r) => r.status !== "no_show");
  const confirmed = counted.filter((r) => r.status === "confirmed" || r.status === "done").length;
  const waiting = counted.filter((r) => r.status === "pending_confirmation").length;
  const reschedule = counted.filter((r) => r.status === "reschedule_requested").length;
  return { total: counted.length, confirmed, waiting, reschedule };
}

/** Variação em % de `cur` sobre `prev`; null sem base para comparar. */
export function deltaPct(cur: number, prev: number): number | null {
  if (prev <= 0) return null;
  return Math.round(((cur - prev) / prev) * 100);
}

/** Mesmo dia do mês anterior (limitado ao último dia dele): base justa para comparar o mês até hoje. */
export function sameDayPrevMonth(date: string): string {
  const y = Number(date.slice(0, 4));
  const m = Number(date.slice(5, 7));
  const d = Number(date.slice(8, 10));
  const py = m === 1 ? y - 1 : y;
  const pm = m === 1 ? 12 : m - 1;
  const last = new Date(Date.UTC(py, pm, 0)).getUTCDate();
  return `${py}-${String(pm).padStart(2, "0")}-${String(Math.min(d, last)).padStart(2, "0")}`;
}

/**
 * Endereço que abre a folha de um agendamento: a agenda no dia dele, com `appt` para a folha abrir sozinha.
 * Pura (recebe `today`) para ficar testável e igual no servidor e no cliente.
 */
export function appointmentHref(startsAt: Date, id: string, today: string): string {
  const day = todayStr(startsAt);
  return `/agenda?${day === today ? "" : `d=${day}&`}appt=${encodeURIComponent(id)}`;
}
