// Consultas da aba Equipe do Financeiro. Sempre dentro de `withTenant` (o RLS limita ao salão).
import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { paidCentsOf } from "@/features/wallet/core";

export type WeekRevenue = { professionalId: string; week: number; cents: number };
export type ServiceRevenue = { serviceId: string; name: string; cents: number; count: number };

const iso = (d: Date) => d.toISOString();

/**
 * Faturado dos concluídos por profissional e faixa do mês (0 = dias 1–7 … 4 = 29 em diante), no fuso do salão.
 * O sinal retido de falta fica fora daqui (entra só no faturado): diferença pequena, aceita.
 */
export async function weeklyRevenue(tx: Tx, [from, to]: [Date, Date]): Promise<WeekRevenue[]> {
  const rows = await tx.execute<WeekRevenue>(sql`
    select a.professional_id as "professionalId",
      least((extract(day from a.starts_at at time zone 'America/Sao_Paulo')::int - 1) / 7, 4)::int as week,
      sum(${paidCentsOf(sql`a.id`)})::int as cents
    from appointments a
    where a.status = 'done'
      and a.starts_at >= ${iso(from)}::timestamptz and a.starts_at < ${iso(to)}::timestamptz
    group by 1, 2`);
  return rows.map((r) => ({ professionalId: r.professionalId, week: r.week, cents: r.cents }));
}

/** Serviços concluídos do período, do que mais rendeu para o que menos; o corte (top N) é de quem chama. */
export async function serviceRevenue(
  tx: Tx,
  [from, to]: [Date, Date],
  professionalId?: string,
): Promise<ServiceRevenue[]> {
  const rows = await tx.execute<ServiceRevenue>(sql`
    select s.id as "serviceId", s.name, sum(${paidCentsOf(sql`a.id`)})::int as cents, count(*)::int as count
    from appointments a
    join services s on s.id = a.service_id
    where a.status = 'done'
      and a.starts_at >= ${iso(from)}::timestamptz and a.starts_at < ${iso(to)}::timestamptz
      and ${professionalId ? sql`a.professional_id = ${professionalId}` : sql`true`}
    group by s.id
    order by cents desc, s.name`);
  return rows.map((r) => ({ serviceId: r.serviceId, name: r.name, cents: r.cents, count: r.count }));
}
