import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { paidCentsOf } from "@/features/wallet/core";
import { monthRange } from "@/features/finance/period";
import { todayStr } from "@/lib/dates";
import { owedCents } from "@/features/payroll/compute";
import { rentDue, shareOf, type Bond, type Terms } from "./terms";

export type CommissionRow = {
  professionalId: string;
  name: string;
  bond: Bond;
  /** Atendimentos concluídos no período */
  services: number;
  /** Valor recebido: pago dos concluídos (desconto e sessão de pacote já reduzem) + sinal retido das faltas */
  receivedCents: number;
  /** Parte do recebido que caiu na conta do salão (`payee = salon`) */
  heldCents: number;
  professionalCents: number;
  salonCents: number;
  /** Aluguel do período (dias, semanas ou meses com atendimento concluído) */
  rentCents: number;
  /** Salário: só informativo, não entra no saldo */
  salaryCents: number | null;
  /** Dias com atendimento concluído dentro do período (fuso do salão) */
  workedDays: number;
  /** Saldo positivo: o salão paga à profissional; negativo: a receber dela */
  direction: "pay_professional" | "receive_from_professional";
  balanceCents: number;
};

/** Resumo do mês de uma profissional na Equipe (só a dona recebe). Os três valores vêm null no aluguel. */
export type MonthSummary = Pick<
  CommissionRow,
  "services" | "rentCents" | "salaryCents" | "workedDays" | "direction" | "balanceCents"
> & { receivedCents: number | null; professionalCents: number | null; salonCents: number | null };

/**
 * O que da linha de comissão vai para o navegador da dona. No aluguel o dinheiro dos clientes é privado da
 * profissional (D1): só saem o aluguel, o saldo (o que o salão segurou menos o aluguel) e as contagens.
 */
export function monthSummaryOf(row: CommissionRow): MonthSummary {
  const hers = row.bond === "rent";
  return {
    services: row.services,
    receivedCents: hers ? null : row.receivedCents,
    professionalCents: hers ? null : row.professionalCents,
    salonCents: hers ? null : row.salonCents,
    rentCents: row.rentCents,
    salaryCents: row.salaryCents,
    workedDays: row.workedDays,
    direction: row.direction,
    balanceCents: row.balanceCents,
  };
}

type Raw = {
  id: string;
  name: string;
  bond: Bond;
  commission_pct: string | null;
  salon_pct: string | null;
  salary_cents: number | null;
  rent_cents: number | null;
  rent_period: Terms["rentPeriod"];
  payout_to: Terms["payoutTo"];
  services: number;
  received: number;
  held: number;
  days: string[];
};

const num = (v: string | null) => (v == null ? null : Number(v));

/** O que um atendimento concluído ou falta (alias `a`) conta: o pago do concluído ou o sinal retido da falta. */
export const baseCentsOf = (payee?: "salon") => sql`case when a.status = 'done' then ${paidCentsOf(sql`a.id`, payee)}
  else coalesce((select sum(l.amount_cents) from client_ledger l where l.appointment_id = a.id and l.kind = 'retained'
                 ${payee ? sql`and l.payee = ${payee}` : sql``}), 0) end`;

/**
 * Comissão de cada profissional no período `[from, to)` (consulta agregada, sem tabela de resumo). Entram as
 * ativas e as que tiveram atendimento no período. Base (§6.2): concluído conta `paidCentsOf`; falta conta o sinal
 * retido (soma dos `retained`, já com as anulações). Dias trabalhados (aluguel) = dias com atendimento concluído,
 * no fuso do salão; falta não conta como dia trabalhado. O mês inteiro é calculado
 * pelo vínculo atual (sem histórico no v1).
 * `[from, to)` são instantes com os limites no fuso do salão (Brasília); para um mês, use `commissionsForMonth`
 * (nunca o mês em UTC: o fim da noite do último dia iria para o mês seguinte).
 */
export async function commissionsInRange(
  tx: Tx,
  [from, to]: [Date, Date],
  professionalId?: string,
  /** A profissional da própria dona: fica fora da lista (ela não paga comissão a si mesma); pedida pelo id, vem */
  ownerProfessionalId?: string | null,
): Promise<CommissionRow[]> {
  const period: [string, string] = [todayStr(from), todayStr(to)];
  const rows = (await tx.execute(sql`
    select p.id, p.display_name as name, p.bond, p.commission_pct, p.salon_pct, p.salary_cents, p.rent_cents,
      p.rent_period, p.payout_to,
      (count(a.id) filter (where a.status = 'done'))::int as services,
      coalesce(sum(${baseCentsOf()}), 0)::int as received,
      coalesce(sum(${baseCentsOf("salon")}), 0)::int as held,
      -- dias trabalhados com uma semana de folga em cada ponta: a semana do aluguel é do mês da quinta dela
      coalesce((select array_agg(distinct to_char(x.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD'))
        from appointments x where x.professional_id = p.id and x.status = 'done'
          and x.starts_at >= ${from.toISOString()}::timestamptz - interval '7 days'
          and x.starts_at < ${to.toISOString()}::timestamptz + interval '7 days'), '{}') as days
    from professionals p
    left join appointments a on a.professional_id = p.id
      and a.status in ('done', 'no_show')
      and a.starts_at >= ${from.toISOString()}::timestamptz and a.starts_at < ${to.toISOString()}::timestamptz
    where ${professionalId ? sql`p.id = ${professionalId}` : ownerProfessionalId ? sql`p.id <> ${ownerProfessionalId}` : sql`true`}
    group by p.id
    having p.active or count(a.id) > 0 or ${professionalId ? sql`true` : sql`false`}
    order by p.position, p.created_at`)) as unknown as Raw[];

  return rows.map((r) => {
    const terms: Terms = {
      bond: r.bond,
      commissionPct: num(r.commission_pct),
      salaryCents: r.salary_cents,
      salonPct: num(r.salon_pct),
      rentCents: r.rent_cents,
      rentPeriod: r.rent_period,
      payoutTo: r.payout_to,
      // a chave de ofertas não muda a divisão do dinheiro
      canOwnOffers: null,
    };
    const share = shareOf(terms, r.received);
    const rentCents = rentDue(terms, r.days, period);
    const balanceCents = owedCents({ bond: r.bond, shareCents: share.professionalCents, rentCents, heldCents: r.held });
    return {
      professionalId: r.id,
      name: r.name,
      bond: r.bond,
      services: r.services,
      receivedCents: r.received,
      heldCents: r.held,
      ...share,
      rentCents,
      salaryCents: r.salary_cents,
      workedDays: r.days.filter((d) => d >= period[0] && d < period[1]).length,
      direction: balanceCents >= 0 ? "pay_professional" : "receive_from_professional",
      balanceCents,
    };
  });
}

/**
 * Troca o aluguel da linha por outro (o do fechamento) e refaz o saldo: o aluguel só subtrai, basta somar a diferença.
 */
export function withRent(row: CommissionRow, rentCents: number): CommissionRow {
  const balanceCents = row.balanceCents + row.rentCents - rentCents;
  return { ...row, rentCents, balanceCents, direction: balanceCents >= 0 ? "pay_professional" : "receive_from_professional" };
}

/** Comissão do mês "YYYY-MM" com os limites de Brasília (`finance/period.monthRange`). */
export function commissionsForMonth(
  tx: Tx,
  ym: string,
  professionalId?: string,
  ownerProfessionalId?: string | null,
): Promise<CommissionRow[]> {
  return commissionsInRange(tx, monthRange(ym).range, professionalId, ownerProfessionalId);
}
