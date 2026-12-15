import "server-only";
import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { monthRange } from "@/features/finance/period";
import { getHours } from "@/features/hours/core";
import { weekdayOf } from "@/features/hours/slots";
import { occupancy, openMinutes } from "@/features/management/core";
import { blocksIn, proStats } from "@/features/management/queries";
import { dayRange, todayStr } from "@/lib/dates";
import { monthsEndingAt, nowStatus, positions, teamAverage, type ProOverview } from "./overview";

/** Concluídos por profissional e mês (no fuso do salão) entre `from` e `to`. */
async function doneByMonth(tx: Tx, from: Date, to: Date): Promise<Map<string, number>> {
  const rows = await tx.execute<{ id: string; ym: string; n: number }>(sql`
    select a.professional_id as id, to_char(a.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM') as ym,
      count(*)::int as n
    from appointments a
    where a.status = 'done'
      and a.starts_at >= ${from.toISOString()}::timestamptz and a.starts_at < ${to.toISOString()}::timestamptz
    group by 1, 2`);
  return new Map(rows.map((r) => [`${r.id}:${r.ym}`, r.n]));
}

/** Atendimentos de hoje com o nome de quem é atendido. Falta fica fora: quem faltou não está sendo atendido. */
async function todayByPro(tx: Tx, [from, to]: [Date, Date]) {
  const rows = await tx.execute<{ id: string; starts_at: string; ends_at: string; client: string }>(sql`
    select a.professional_id as id, a.starts_at, a.ends_at, c.name as client
    from appointments a join clients c on c.id = a.client_id
    where a.status in ('done', 'confirmed', 'pending_confirmation')
      and a.starts_at >= ${from.toISOString()}::timestamptz and a.starts_at < ${to.toISOString()}::timestamptz
    order by a.starts_at`);
  return Map.groupBy(
    rows.map((r) => ({ id: r.id, client: r.client, startsAt: new Date(r.starts_at), endsAt: new Date(r.ends_at) })),
    (a) => a.id,
  );
}

/**
 * Resumo de cada profissional da Equipe no mês `ym`. Sem dinheiro (esse vem de `loadCommissions`, só para a dona),
 * então serve para a gerente também. Sempre dentro de `withTenant`.
 */
export async function loadTeamOverview(
  tx: Tx,
  now: Date,
  ym: string,
  pros: { id: string; active: boolean; hasAccess: boolean }[],
): Promise<{ byId: Map<string, ProOverview>; teamMonths: number[] }> {
  const months = monthsEndingAt(ym, 6);
  const range = monthRange(ym).range;
  const today = todayStr(now);
  const day = dayRange(today);
  const counts = await doneByMonth(tx, monthRange(months[0]!).range[0], range[1]);
  const appts = await todayByPro(tx, day);
  const stats = new Map((await proStats(tx, range, now)).map((s) => [s.professionalId, s]));
  const blocks = await blocksIn(tx, range);

  const rows = [];
  for (const p of pros) {
    const hours = await getHours(tx, p.id);
    const mine = blocks.filter((b) => b.professionalId === p.id || b.professionalId === null);
    // Expediente de hoje que sobra depois da pausa e dos bloqueios: zero = folga (inclui bloqueio do dia inteiro)
    const working = hours[weekdayOf(today)] != null && openMinutes(hours, mine, day, day[1]) > 0;
    const series = months.map((m) => counts.get(`${p.id}:${m}`) ?? 0);
    rows.push({
      ...p,
      series,
      done: series.at(-1)!,
      donePrev: series.at(-2)!,
      now: nowStatus({ ...p, working, today: appts.get(p.id) ?? [], now }),
      occupancyPct: occupancy(stats.get(p.id)?.bookedMinutes ?? 0, openMinutes(hours, mine, range, now)),
    });
  }
  const rank = positions(rows);
  return {
    byId: new Map(
      rows.map((r) => [
        r.id,
        {
          professionalId: r.id,
          now: r.now,
          done: r.done,
          donePrev: r.donePrev,
          occupancyPct: r.occupancyPct,
          position: rank.get(r.id) ?? null,
          months: r.series,
        },
      ]),
    ),
    teamMonths: teamAverage(rows.filter((r) => r.active).map((r) => r.series)),
  };
}
