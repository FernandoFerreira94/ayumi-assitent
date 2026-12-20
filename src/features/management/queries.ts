// Consultas agregadas da Gestão: uma por bloco de números, nada por atendimento. Sempre dentro de `withTenant`
// (o RLS limita ao salão). Nenhuma delas lê dinheiro: valores vêm só de `team/commission`, quando o papel pode ver.
import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import type { Bond } from "@/features/team/terms";
import type { Interval } from "./core";

/** Status que ocupam a agenda para a ocupação (cancelado e "pediu para remarcar" não contam). */
const BOOKED = sql`('done', 'confirmed', 'no_show', 'pending_confirmation')`;

const iso = (d: Date) => d.toISOString();

export type ProStats = {
  professionalId: string;
  name: string;
  color: string | null;
  bond: Bond;
  /** Concluídos no período */
  done: number;
  /** Valor (já com desconto e extra) dos concluídos no período, em centavos */
  doneCents: number;
  noShow: number;
  /** Minutos agendados (concluídos, confirmados, faltas e a confirmar) que começam antes de `bookedUntil` */
  bookedMinutes: number;
};

/**
 * Números de cada profissional no período `[from, to)`: as ativas e as que tiveram atendimento nele (mesmo
 * critério de `commissionsInRange`). Ocupação só conta o que começa antes de `bookedUntil` (o agora), igual ao
 * expediente de `openMinutes`. Com `professionalId`, só ela.
 */
export async function proStats(
  tx: Tx,
  [from, to]: [Date, Date],
  bookedUntil: Date,
  professionalId?: string,
): Promise<ProStats[]> {
  const rows = await tx.execute<{
    id: string;
    name: string;
    color: string | null;
    bond: Bond;
    done: number;
    done_cents: number;
    no_show: number;
    booked: number;
  }>(sql`
    select p.id, p.display_name as name, p.color, p.bond,
      (count(a.id) filter (where a.status = 'done'))::int as done,
      coalesce(sum(a.price_cents) filter (where a.status = 'done'), 0)::int as done_cents,
      (count(a.id) filter (where a.status = 'no_show'))::int as no_show,
      coalesce(sum(extract(epoch from a.ends_at - a.starts_at) / 60)
        filter (where a.starts_at < ${iso(bookedUntil)}::timestamptz), 0)::int as booked
    from professionals p
    left join appointments a on a.professional_id = p.id
      and a.status in ${BOOKED}
      and a.starts_at >= ${iso(from)}::timestamptz and a.starts_at < ${iso(to)}::timestamptz
    where ${professionalId ? sql`p.id = ${professionalId}` : sql`true`}
    group by p.id
    having p.active or count(a.id) > 0 or ${professionalId ? sql`true` : sql`false`}
    order by p.position, p.created_at`);
  return rows.map((r) => ({
    professionalId: r.id,
    name: r.name,
    color: r.color,
    bond: r.bond,
    done: r.done,
    doneCents: r.done_cents,
    noShow: r.no_show,
    bookedMinutes: r.booked,
  }));
}

export type BookedHour = { date: string; hour: number; minutes: number };

/**
 * Minutos agendados do salão todo por dia e hora local de início (para o mapa dia × turno). O turno sai de
 * `core.shiftOf` em quem chama: a fronteira manhã/tarde/noite fica num lugar só.
 */
export async function bookedByHour(tx: Tx, [from, to]: [Date, Date], bookedUntil: Date): Promise<BookedHour[]> {
  const end = new Date(Math.min(to.getTime(), bookedUntil.getTime()));
  if (end <= from) return [];
  const rows = await tx.execute<{ day: string; hour: number; minutes: number }>(sql`
    select to_char(a.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day,
      extract(hour from a.starts_at at time zone 'America/Sao_Paulo')::int as hour,
      sum(extract(epoch from a.ends_at - a.starts_at) / 60)::int as minutes
    from appointments a
    where a.status in ${BOOKED}
      and a.starts_at >= ${iso(from)}::timestamptz and a.starts_at < ${iso(end)}::timestamptz
    group by 1, 2`);
  return rows.map((r) => ({ date: r.day, hour: r.hour, minutes: r.minutes }));
}

export type BlockRow = Interval & { professionalId: string | null };

/** Bloqueios que cruzam o período (os que viraram atendimento não contam); null = salão todo. */
export async function blocksIn(tx: Tx, [from, to]: [Date, Date], professionalId?: string): Promise<BlockRow[]> {
  const rows = await tx.execute<{ professional_id: string | null; starts_at: string; ends_at: string }>(sql`
    select b.professional_id, b.starts_at, b.ends_at from blocks b
    where b.starts_at < ${iso(to)}::timestamptz and b.ends_at > ${iso(from)}::timestamptz
      and b.converted_at is null
      and ${professionalId ? sql`(b.professional_id = ${professionalId} or b.professional_id is null)` : sql`true`}`);
  return rows.map((r) => ({
    professionalId: r.professional_id,
    start: new Date(r.starts_at),
    end: new Date(r.ends_at),
  }));
}

/** Os 3 serviços mais feitos (concluídos) por profissional no período. */
export async function topServices(
  tx: Tx,
  [from, to]: [Date, Date],
): Promise<Map<string, { name: string; count: number }[]>> {
  const rows = await tx.execute<{ professional_id: string; name: string; n: number }>(sql`
    select professional_id, name, n from (
      select a.professional_id, s.name, count(*)::int as n,
        row_number() over (partition by a.professional_id order by count(*) desc, s.name, s.id) as rk
      from appointments a join services s on s.id = a.service_id
      where a.status = 'done'
        and a.starts_at >= ${iso(from)}::timestamptz and a.starts_at < ${iso(to)}::timestamptz
      group by a.professional_id, s.id -- por id: dois serviços com o mesmo nome não se somam; mostra o nome atual
    ) t where rk <= 3
    order by professional_id, rk`);
  const out = new Map<string, { name: string; count: number }[]>();
  for (const r of rows) {
    const list = out.get(r.professional_id) ?? [];
    list.push({ name: r.name, count: r.n });
    out.set(r.professional_id, list);
  }
  return out;
}

/** Clientes cujo primeiro atendimento concluído no salão cai no período. */
export async function countNewClients(tx: Tx, [from, to]: [Date, Date]): Promise<number> {
  const [row] = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from (
      select a.client_id from appointments a where a.status = 'done'
      group by a.client_id
      having min(a.starts_at) >= ${iso(from)}::timestamptz and min(a.starts_at) < ${iso(to)}::timestamptz
    ) t`);
  return row?.n ?? 0;
}

/** Início do próximo bloqueio dela (ou do salão todo) a partir de agora, ou null. */
export async function nextBlockStart(tx: Tx, professionalId: string, now: Date): Promise<Date | null> {
  const [row] = await tx.execute<{ starts_at: string }>(sql`
    select b.starts_at from blocks b
    where (b.professional_id = ${professionalId} or b.professional_id is null)
      and b.converted_at is null and b.ends_at > ${iso(now)}::timestamptz
    order by b.starts_at limit 1`);
  return row ? new Date(row.starts_at) : null;
}

/** Vínculo dela (para Meus números com a comissão desligada), ou null se não é do salão ativo. */
export async function bondOf(tx: Tx, professionalId: string): Promise<Bond | null> {
  const [row] = await tx.execute<{ bond: Bond }>(sql`select bond from professionals where id = ${professionalId}`);
  return row?.bond ?? null;
}
