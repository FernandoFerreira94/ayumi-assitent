import "server-only";
import type { Tx } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import { listBlocks } from "@/features/blocks/core";
import { getHours, getHoursOfEach } from "@/features/hours/core";
import { weekdayOf } from "@/features/hours/slots";
import { isServiceColor } from "@/features/services/catalog";
import type { AgendaScope } from "@/features/team/agenda-scope";
import { listProfessionals } from "@/features/team/core";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { dayLine, type DayLine } from "./day-line";
import { loadNext, type DayRow, type NextInfo } from "./next";
import type { LaterItem } from "./NextDrawer";
import { groupUpcoming, upcoming } from "./rules";

type DayView = { next: NextInfo | null; later: LaterItem[]; count: number; line: DayLine };

/** Um bloco da gaveta no Empresa: a profissional e o dia dela. */
export type TeamGroup = DayView & { professionalId: string; label: string; color: string | null };

/**
 * Um dia da gaveta. No Empresa, `next`/`later`/`count` são os do filtro do Painel; sem filtro, `next` é null,
 * `later` é vazio e `count` soma os grupos.
 */
export type DrawerDay = DayView & { date: string; groups?: TeamGroup[] };

export type DrawerData = {
  /** O dia aberto no Painel e o seguinte. */
  days: [DrawerDay, DrawerDay];
  /** Número da lingueta: o do filtro do Painel (todas, ou só a profissional escolhida). */
  count: number;
  /** Só com 2+ profissionais ativas (chips): o filtro do Painel, ou "all". */
  initial?: string;
};

const laterItem = (r: DayRow): LaterItem => ({
  id: r.id,
  startsAt: r.startsAt,
  clientName: r.clientName,
  serviceName: r.serviceName,
  serviceColor: r.serviceColor,
  status: r.status,
  professionalId: r.professionalId,
});

/** "Todas" sem ninguém: fechado só se todas fecham; há vaga se qualquer uma tem. */
const mergeLines = (lines: DayLine[]): DayLine => ({
  closed: lines.every((l) => l.closed),
  window: { start: Math.min(...lines.map((l) => l.window.start)), end: Math.max(...lines.map((l) => l.window.end)) },
  items: lines.flatMap((l) => l.items),
  gaps: lines.flatMap((l) => l.gaps),
});

/**
 * Dados da Gaveta dos Próximos (celular, dia aberto + dia seguinte). `rows` = o dia aberto já no filtro do Painel.
 * Em outro dia que não hoje, a contagem parte do começo dele (hoje, de agora).
 * Sem opções de profissional (salão de uma só, ou login de profissional): o resumo da cliente, o expediente e
 * os bloqueios são os da profissional logada (`professionalId`).
 * Com 2+ ativas: um grupo por profissional, na ordem do filtro, com o dia inteiro (sem filtro); `seeMoney` false
 * (gerente) tira o "Já gastou" de todos.
 */
export async function loadDrawer(
  tx: Tx,
  { rows, date, now, scope, professionalId, seeMoney }: {
    rows: DayRow[];
    date: string;
    now: Date;
    scope: AgendaScope;
    professionalId?: string;
    seeMoney: boolean;
  },
): Promise<DrawerData> {
  const team = scope.choices.length >= 2;
  const ids = scope.choices.map((c) => c.id);
  const [pros, weeks] = team
    ? await Promise.all([listProfessionals(tx), getHoursOfEach(tx, ids)])
    : [[], [await getHours(tx, professionalId)]];
  const colorOf = new Map(pros.map((p) => [p.id, isServiceColor(p.color) ? p.color : null]));

  async function loadDay(day: string, filtered?: DayRow[]): Promise<DrawerDay> {
    const ref = day === todayStr(now) ? now : dayRange(day)[0];
    const weekday = weekdayOf(day);

    if (!team) {
      const dayRows = filtered ?? (await listDay(tx, dayRange(day), scope.filterId));
      const [next, blocks] = await Promise.all([
        loadNext(tx, dayRows, day, now, professionalId, seeMoney),
        listBlocks(tx, dayRange(day), professionalId),
      ]);
      const { count, later } = upcoming(dayRows, ref, next?.appointmentId ?? null, 20);
      const line = dayLine({ date: day, rows: dayRows, blocks, hours: weeks[0][weekday], now });
      return { date: day, next, later: later.map(laterItem), count, line };
    }

    const all = filtered && !scope.filterId ? filtered : await listDay(tx, dayRange(day));
    const blocks = await listBlocks(tx, dayRange(day));
    const raw = groupUpcoming(
      all,
      ref,
      scope.choices.map((c) => ({ id: c.id, label: c.label, color: colorOf.get(c.id) ?? null })),
    );
    const groups: TeamGroup[] = await Promise.all(
      raw.map(async (g, i) => {
        const own = all.filter((r) => r.professionalId === g.professionalId);
        return {
          professionalId: g.professionalId,
          label: g.label,
          color: g.color,
          count: g.count,
          next: g.next ? await loadNext(tx, own, day, now, undefined, seeMoney) : null,
          later: g.later.map(laterItem),
          line: dayLine({
            date: day,
            rows: own,
            // Os dela e os do salão todo
            blocks: blocks.filter((b) => !b.professionalId || b.professionalId === g.professionalId),
            hours: weeks[i][weekday],
            now,
          }),
        };
      }),
    );
    const picked = groups.find((g) => g.professionalId === scope.filterId);
    return {
      date: day,
      next: picked?.next ?? null,
      later: picked?.later ?? [],
      count: picked ? picked.count : groups.reduce((n, g) => n + g.count, 0),
      line: picked?.line ?? mergeLines(groups.map((g) => g.line)),
      groups,
    };
  }

  const days: [DrawerDay, DrawerDay] = [await loadDay(date, rows), await loadDay(addDays(date, 1))];
  return { days, count: days[0].count, initial: team ? (scope.filterId ?? "all") : undefined };
}
