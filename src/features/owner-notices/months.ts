// Frases do mês no banco (platform_notice_months): uma linha por mês, sem estabelecimento, lida e escrita só pelo
// servidor. Vale para sorteio o mês com `approved_at`; o status só conta em que pé está a última geração.
import "server-only";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { addDays } from "@/lib/dates";
import { NOTICE_PROMPT_VERSION, type GenUsage } from "./generate";
import { holidaysBetween } from "./holidays";
import { cleanMonth, type MonthPhrases } from "./phrases";

export type NoticeMonth = {
  /** YYYY-MM */
  month: string;
  status: "generating" | "draft" | "approved" | "failed";
  phrases: MonthPhrases;
  generations: number;
  approvedAt: Date | null;
};

/** Deste dia em diante, o mês a preparar é o seguinte. */
const NEXT_MONTH_FROM_DAY = 20;
const MAX_GENERATIONS = 3;

export function targetMonth(today: string): string {
  const month = today.slice(0, 7);
  return Number(today.slice(8)) >= NEXT_MONTH_FROM_DAY ? addDays(`${month}-28`, 4).slice(0, 7) : month;
}

/** Datas do mês que ganham mensagem às clientes. */
export function greetDates(month: string): { date: string; name: string }[] {
  return holidaysBetween(`${month}-01`, `${month}-31`)
    .filter((h) => h.scope === "nacional" && h.greet)
    .map(({ date, name }) => ({ date, name }));
}

const firstDay = (month: string) => `${month}-01`;
const stored = (month: string, raw: unknown) =>
  cleanMonth(
    raw,
    greetDates(month).map((d) => d.date),
  );

/**
 * Reserva uma geração (atômico). Nega: a quarta do mês, outra em andamento há menos de 15 minutos e a que falhou
 * hoje. `onlyMissing` é o do job, que nunca gera por cima de frases; sem ele é o "gerar de novo" do Admin.
 */
export async function claimMonth(month: string, { onlyMissing = false } = {}): Promise<boolean> {
  const rows = await getDb().execute(sql`
    insert into platform_notice_months as n (month, status, generations, claimed_at)
    values (${firstDay(month)}, 'generating', 1, now())
    on conflict (month) do update
      set status = 'generating', generations = n.generations + 1, claimed_at = now(), updated_at = now()
      where n.generations < ${MAX_GENERATIONS}
        and (n.status <> 'generating' or n.claimed_at < now() - interval '15 minutes')
        and (n.status <> 'failed'
          or (n.claimed_at at time zone 'America/Sao_Paulo')::date < (now() at time zone 'America/Sao_Paulo')::date)
        ${onlyMissing ? sql`and n.phrases = '{}'::jsonb` : sql``}
    returning 1`);
  return rows.length > 0;
}

const spend = (u: GenUsage | undefined) => sql`input_tokens = input_tokens + ${u?.inputTokens ?? 0},
  output_tokens = output_tokens + ${u?.outputTokens ?? 0}, cost_micros = cost_micros + ${u?.costMicros ?? 0},
  prompt_version = ${NOTICE_PROMPT_VERSION}, updated_at = now()`;

/** Frases novas pedem nova aprovação. */
export async function saveDraft(month: string, phrases: MonthPhrases, usage: GenUsage): Promise<void> {
  await getDb().execute(sql`
    update platform_notice_months
    set status = 'draft', phrases = ${JSON.stringify(phrases)}::text::jsonb, approved_at = null, approved_by = null,
      ${spend(usage)}
    where month = ${firstDay(month)}`);
}

/** O que já havia (frases e aprovação) continua valendo. */
export async function failMonth(month: string, usage?: GenUsage): Promise<void> {
  await getDb().execute(sql`
    update platform_notice_months
    set status = case when approved_at is not null then 'approved' when phrases <> '{}'::jsonb then 'draft'
      else 'failed' end, ${spend(usage)}
    where month = ${firstDay(month)}`);
}

/** Marca o lembrete de aprovação; `true` uma vez só, e apenas para rascunho sem aprovação. */
export async function claimReminder(month: string): Promise<boolean> {
  const rows = await getDb().execute(sql`
    update platform_notice_months set reminded_at = now(), updated_at = now()
    where month = ${firstDay(month)} and reminded_at is null and approved_at is null and phrases <> '{}'::jsonb
    returning 1`);
  return rows.length > 0;
}

export async function getMonth(month: string): Promise<NoticeMonth | null> {
  const [row] = await getDb().execute<{
    status: NoticeMonth["status"];
    phrases: unknown;
    generations: number;
    approved_at: string | Date | null;
  }>(sql`
    select status, phrases, generations, approved_at from platform_notice_months where month = ${firstDay(month)}`);
  if (!row) return null;
  return {
    month,
    status: row.status,
    phrases: stored(month, row.phrases),
    generations: row.generations,
    approvedAt: row.approved_at ? new Date(row.approved_at) : null,
  };
}

/** Só os meses aprovados entre os pedidos, por YYYY-MM. */
export async function approvedPhrases(months: string[]): Promise<Map<string, MonthPhrases>> {
  if (!months.length) return new Map();
  const rows = await getDb().execute<{ month: string; phrases: unknown }>(sql`
    select to_char(month, 'YYYY-MM') as month, phrases from platform_notice_months
    where approved_at is not null and month in (${sql.join(
      months.map((m) => sql`${firstDay(m)}::date`),
      sql`, `,
    )})`);
  return new Map(rows.map((r) => [r.month, stored(r.month, r.phrases)]));
}
