import "server-only";
import type { Tx } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import { isServiceColor } from "@/features/services/catalog";
import type { AgendaScope } from "@/features/team/agenda-scope";
import { listProfessionals } from "@/features/team/core";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { loadNext, type DayRow, type NextInfo } from "./next";
import type { LaterItem } from "./NextDrawer";
import { groupUpcoming, openOfDay, upcoming } from "./rules";

/** Um bloco da gaveta no Empresa: a profissional, quantas faltam hoje, a próxima dela e até 3 depois. */
export type TeamGroup = {
  professionalId: string;
  label: string;
  color: string | null;
  count: number;
  next: NextInfo | null;
  later: LaterItem[];
};

export type DrawerData = {
  /** Vista única (Individual, login de profissional, ou a profissional do filtro no Empresa). */
  next: NextInfo | null;
  later: LaterItem[];
  /** Atendimentos abertos do dia seguinte (com a profissional, para o chip filtrar). */
  tomorrow: LaterItem[];
  /** Número da lingueta: o do filtro do Painel (todas, ou só a profissional escolhida). */
  count: number;
  /** Só com 2+ profissionais ativas: chips "Todas" + uma por profissional. `initial` = o filtro do Painel. */
  team?: { initial: string; groups: TeamGroup[] };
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

/**
 * Dados da Gaveta dos Próximos (celular, dia aberto + dia seguinte). `rows` = o dia já no filtro do Painel.
 * Em outro dia que não hoje, a contagem parte do começo dele (hoje, de agora).
 * Sem opções de profissional (salão de uma só, ou login de profissional): o caminho de sempre, com o resumo
 * da cliente contado só nos atendimentos da profissional logada (`professionalId`).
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
  const ref = date === todayStr(now) ? now : dayRange(date)[0];
  const tomorrow = openOfDay(await listDay(tx, dayRange(addDays(date, 1)), scope.filterId)).map(laterItem);

  if (scope.choices.length < 2) {
    const next = await loadNext(tx, rows, date, now, professionalId, seeMoney);
    const { count, later } = upcoming(rows, ref, next?.appointmentId ?? null);
    return { next, later: later.map(laterItem), tomorrow, count };
  }

  const [all, pros] = await Promise.all([
    scope.filterId ? listDay(tx, dayRange(date)) : rows,
    listProfessionals(tx),
  ]);
  const colorOf = new Map(pros.map((p) => [p.id, isServiceColor(p.color) ? p.color : null]));
  const raw = groupUpcoming(
    all,
    ref,
    scope.choices.map((c) => ({ id: c.id, label: c.label, color: colorOf.get(c.id) ?? null })),
  );
  const groups: TeamGroup[] = await Promise.all(
    raw.map(async (g) => ({
      professionalId: g.professionalId,
      label: g.label,
      color: g.color,
      count: g.count,
      next: g.next
        ? await loadNext(tx, all.filter((r) => r.professionalId === g.professionalId), date, now, undefined, seeMoney)
        : null,
      later: g.later.map(laterItem),
    })),
  );
  const picked = scope.filterId ? groups.find((g) => g.professionalId === scope.filterId) : undefined;
  return {
    next: picked?.next ?? null,
    later: picked?.later ?? [],
    tomorrow,
    count: picked ? picked.count : groups.reduce((n, g) => n + g.count, 0),
    team: { initial: scope.filterId ?? "all", groups },
  };
}
