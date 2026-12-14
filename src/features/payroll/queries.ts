import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, isNull, sql, or } from "drizzle-orm";
import { isUuid } from "@/lib/uuid";
import { withTenant, type Tx } from "@/db/client";
import { payrollAdjustments, payrollClosings, payrollLines, payrollReceipts, professionals } from "@/db/schema";
import { getFeatures } from "@/features/salon/features";
import { baseCentsOf, commissionsInRange } from "@/features/team/commission";
import { ownerProfessionalOf } from "@/features/team/commission-server";
import { listTerms } from "@/features/team/core";
import { shareOf, type Terms } from "@/features/team/terms";
import { canAs, type Actor } from "@/features/team/permissions";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { owedCents, lineTotal, type DraftAdjustment, type DraftLine, type Direction } from "./compute";
import { type PayrollPeriodKind, isClosable, monthEnd, nextOpenPeriod, periodLabel, type Period } from "./period";
import { rentForClosing } from "./rent";

export type PayrollActor = Actor & { tenantId: string };

export type ClosingPreview = { period: Period; lines: DraftLine[]; totalPayCents: number; closable: boolean };

/** Correções olham os fechamentos dos últimos 90 dias (atendimento editado depois do fechamento). */
const CORRECTION_WINDOW_DAYS = 90;
/** O aluguel mensal precisa do mês inteiro: dias trabalhados até 31 dias antes do início do período. */
const RENT_LOOKBACK_DAYS = 31;
/** Teto de segurança das listas sem corte por data (anos de fechamentos semanais de uma equipe). */
const DUE_LIMIT = 1000;

const rangeOf = (p: Period): [Date, Date] => [dayRange(p.start)[0], dayRange(p.end)[1]];

/** Dias (fuso do salão) com atendimento concluído de cada profissional; `from` já considera a folga do aluguel. */
async function workedDaysByPro(tx: Tx, p: Period): Promise<Map<string, string[]>> {
  const from = dayRange(addDays(p.start, -RENT_LOOKBACK_DAYS))[0];
  const to = dayRange(p.end)[1];
  const rows = (await tx.execute(sql`
    select professional_id as id,
      array_agg(distinct to_char(starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD')) as days
    from appointments
    where status = 'done' and starts_at >= ${from.toISOString()}::timestamptz and starts_at < ${to.toISOString()}::timestamptz
    group by professional_id`)) as unknown as { id: string; days: string[] }[];
  return new Map(rows.map((r) => [r.id, r.days]));
}

/** Serviços e dias dos atendimentos concluídos no período (a folha da profissional mostra os dois). */
async function detailsByPro(tx: Tx, p: Period): Promise<Map<string, DraftLine["detail"]>> {
  const [from, to] = rangeOf(p);
  const rows = (await tx.execute(sql`
    select a.professional_id as id, s.name,
      to_char(a.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day, count(*)::int as n
    from appointments a join services s on s.id = a.service_id
    where a.status = 'done' and a.starts_at >= ${from.toISOString()}::timestamptz and a.starts_at < ${to.toISOString()}::timestamptz
    group by 1, 2, 3 order by 3, 2`)) as unknown as { id: string; name: string; day: string; n: number }[];
  const out = new Map<string, DraftLine["detail"]>();
  for (const r of rows) {
    const d = out.get(r.id) ?? { services: [], days: [] };
    const svc = d.services.find((s) => s.name === r.name);
    if (svc) svc.count += r.n;
    else d.services.push({ name: r.name, count: r.n });
    const day = d.days.find((x) => x.date === r.day);
    if (day) day.count += r.n;
    else d.days.push({ date: r.day, count: r.n });
    out.set(r.id, d);
  }
  return out;
}

type Figures = { shareCents: number; rentCents: number; heldCents: number };

/**
 * Parte e aluguel de cada profissional num período, pelo vínculo de hoje (o v1 não guarda histórico de vínculo:
 * trocar o vínculo depois de fechar gera uma correção retroativa nos fechamentos dos últimos 90 dias).
 * Mesma função do fechamento e das correções.
 */
async function periodFigures(
  tx: Tx,
  p: Period,
  ownerId: string | null,
  /** Vínculos e dias já lidos para vários períodos de uma vez (as correções); sem isso lê só para `p` */
  shared?: { terms: Map<string, Terms>; days: Map<string, string[]> },
  professionalId?: string,
) {
  const [rows, terms, days] = await Promise.all([
    commissionsInRange(tx, rangeOf(p), professionalId, ownerId),
    shared?.terms ?? listTerms(tx),
    shared?.days ?? workedDaysByPro(tx, p),
  ]);
  const figures = new Map<string, Figures>();
  for (const r of rows) {
    const t = terms.get(r.professionalId);
    figures.set(r.professionalId, {
      shareCents: r.professionalCents,
      heldCents: r.heldCents,
      rentCents: t ? rentForClosing(t, p, days.get(r.professionalId) ?? []) : 0,
    });
  }
  return { rows, terms, figures };
}

/**
 * Correções: a diferença entre o que um fechamento dos últimos 90 dias gravou e o que o mesmo período dá hoje (atendimento
 * editado depois). O que uma correção anterior já acertou é descontado, então cada diferença aparece uma só vez.
 */
async function pendingCorrections(
  tx: Tx,
  ownerId: string | null,
  today: string,
  professionalId: string,
): Promise<Map<string, DraftAdjustment[]>> {
  const closings = await tx
    .select()
    .from(payrollClosings)
    .where(and(gte(payrollClosings.periodEnd, addDays(today, -CORRECTION_WINDOW_DAYS)), coveringPro(professionalId)))
    .orderBy(payrollClosings.periodStart);
  const out = new Map<string, DraftAdjustment[]>();
  if (closings.length === 0) return out;
  const ids = closings.map((c) => c.id);
  const [lines, applied] = await Promise.all([
    tx.select().from(payrollLines).where(inArray(payrollLines.closingId, ids)),
    tx
      .select()
      .from(payrollAdjustments)
      .where(
        and(
          eq(payrollAdjustments.source, "correction"),
          isNotNull(payrollAdjustments.closingId),
          inArray(payrollAdjustments.originClosingId, ids),
        ),
      ),
  ]);
  // Vínculos e dias trabalhados lidos uma vez para a janela toda (os fechamentos vêm ordenados por início): cada
  // fechamento só refaz a comissão. Dias a mais fora do período não mudam o aluguel (`rentForClosing` olha só o próprio).
  const window = { start: closings[0]!.periodStart, end: closings.reduce((m, c) => (c.periodEnd > m ? c.periodEnd : m), "") };
  const shared = { terms: await listTerms(tx), days: await workedDaysByPro(tx, window) };
  for (const c of closings) {
    const period = { start: c.periodStart, end: c.periodEnd };
    const { rows, figures } = await periodFigures(tx, period, ownerId, shared);
    const bondOf = new Map(rows.map((r) => [r.professionalId, r.bond]));
    const old = new Map(lines.filter((l) => l.closingId === c.id).map((l) => [l.professionalId, l]));
    for (const proId of [professionalId].filter((p) => figures.has(p) || old.has(p))) {
      const f = figures.get(proId);
      const l = old.get(proId);
      // Fechamento antigo do salão inteiro (sem profissional) não devolvia o segurado ao aluguel: compara na regra dele.
      // No fechamento por profissional o segurado só está no total gravado.
      const perPro = c.professionalId !== null;
      const now = f ? owedCents({ bond: bondOf.get(proId)!, ...f, heldCents: perPro ? f.heldCents : 0 }) : 0;
      const before = !l
        ? 0
        : perPro
          ? (l.direction === "pay" ? l.totalCents : -l.totalCents) - l.adjustCents
          : owedCents({ bond: l.bond as DraftLine["bond"], shareCents: l.shareCents, rentCents: l.rentCents, heldCents: 0 });
      const settled = applied
        .filter((a) => a.originClosingId === c.id && a.professionalId === proId)
        .reduce((sum, a) => sum + a.amountCents, 0);
      const delta = now - before - settled;
      if (delta === 0) continue;
      out.set(proId, [
        ...(out.get(proId) ?? []),
        {
          id: null,
          amountCents: delta,
          reason: `Correção de ${periodLabel(period, today)}`,
          source: "correction",
          originClosingId: c.id,
        },
      ]);
    }
  }
  return out;
}

/** Fechamentos que valem para ela: os dela e os antigos do salão inteiro (R7). */
const coveringPro = (professionalId: string) =>
  or(eq(payrollClosings.professionalId, professionalId), isNull(payrollClosings.professionalId));

export async function lastClosedEndOf(tx: Tx, professionalId: string): Promise<string | null> {
  const [last] = await tx
    .select({ end: payrollClosings.periodEnd })
    .from(payrollClosings)
    .where(coveringPro(professionalId))
    .orderBy(desc(payrollClosings.periodEnd))
    .limit(1);
  return last?.end ?? null;
}

export const periodKindOf = (
  pro: { payrollPeriod: PayrollPeriodKind | null },
  f: { payrollPeriod: PayrollPeriodKind },
): PayrollPeriodKind => pro.payrollPeriod ?? f.payrollPeriod;

/** Dia (fuso do salão) do primeiro atendimento concluído ou lançamento dela. */
async function firstActivityOf(tx: Tx, professionalId: string): Promise<string | null> {
  const [row] = (await tx.execute(sql`
    select to_char(least(
      (select min(starts_at) from appointments where professional_id = ${professionalId} and status = 'done'),
      -- o sinal retido de uma falta é lançado depois do dia em que ele conta
      (select min(least(l.occurred_at, a.starts_at)) from client_ledger l join appointments a on a.id = l.appointment_id
        where a.professional_id = ${professionalId})
    ) at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day`)) as unknown as { day: string | null }[];
  return row?.day ?? null;
}

/** O primeiro período ainda não fechado dela. */
async function firstOpenPeriod(
  tx: Tx,
  professionalId: string,
  lastEnd: string | null,
  today: string,
  kind: PayrollPeriodKind,
  anchor: string | null,
): Promise<Period> {
  const firstActivity = lastEnd ? null : await firstActivityOf(tx, professionalId);
  return nextOpenPeriod(lastEnd, today, kind, anchor, firstActivity);
}

/** Há o que acertar no período, sem contar ajustes. Falta com sinal retido conta, mesmo sem atendimento concluído. */
const hasActivity = (bond: Terms["bond"], receivedCents: number, f: Figures): boolean =>
  bond === "rent" ? f.rentCents > 0 || f.heldCents !== 0 : receivedCents > 0 || f.shareCents !== 0;

/**
 * Pula os períodos terminados e sem nada antes do primeiro com atividade (nada fecha um período vazio sozinho). Sem
 * atividade adiante, fica o primeiro. Lê os atendimentos uma vez, seja qual for o número de períodos vazios.
 */
async function periodToPay(
  tx: Tx,
  professionalId: string,
  terms: Terms,
  first: Period,
  today: string,
  kind: PayrollPeriodKind,
  anchor: string | null,
): Promise<{ period: Period; skipped: Period[] }> {
  const from = dayRange(addDays(first.start, -RENT_LOOKBACK_DAYS))[0];
  const to = dayRange(today)[1];
  const days = (await tx.execute(sql`
    select to_char(a.starts_at at time zone 'America/Sao_Paulo', 'YYYY-MM-DD') as day,
      bool_or(a.status = 'done') as worked,
      sum(${baseCentsOf()})::int as received, sum(${baseCentsOf("salon")})::int as held
    from appointments a
    where a.professional_id = ${professionalId} and a.status in ('done', 'no_show')
      and a.starts_at >= ${from.toISOString()}::timestamptz and a.starts_at < ${to.toISOString()}::timestamptz
    group by 1`)) as unknown as { day: string; worked: boolean; received: number; held: number }[];
  const workedDays = days.filter((d) => d.worked).map((d) => d.day);

  const skipped: Period[] = [];
  for (let period = first; ; period = nextOpenPeriod(period.end, today, kind, anchor, null)) {
    const inside = days.filter((d) => d.day >= period.start && d.day <= period.end);
    const received = inside.reduce((s, d) => s + d.received, 0);
    const figures = {
      shareCents: shareOf(terms, received).professionalCents,
      heldCents: inside.reduce((s, d) => s + d.held, 0),
      rentCents: rentForClosing(terms, period, workedDays),
    };
    if (hasActivity(terms.bond, received, figures)) return { period, skipped };
    if (!isClosable(period, today)) return { period: first, skipped: [] };
    skipped.push(period);
  }
}

export type ProClosingPreview = {
  professionalId: string;
  period: Period;
  line: DraftLine | null;
  closable: boolean;
  /** Períodos já terminados e sem nada antes de `period`: o fechamento grava cada um vazio, sem deixar buraco */
  skipped: Period[];
};

/**
 * Período em aberto de uma profissional e a linha calculada agora. Null: comissão desligada, a dona ou id de fora.
 * O período é escolhido pela atividade (`periodToPay`); os ajustes pendentes entram no escolhido.
 */
export async function draftOpenPeriodFor(
  tx: Tx,
  professionalId: string,
  ownerId: string | null,
  today: string,
): Promise<ProClosingPreview | null> {
  const features = await getFeatures(tx);
  if (!features.commissionEnabled || professionalId === ownerId) return null;
  const [pro] = await tx
    .select({ name: professionals.displayName, payrollPeriod: professionals.payrollPeriod })
    .from(professionals)
    .where(eq(professionals.id, professionalId));
  if (!pro) return null;
  const lastEnd = await lastClosedEndOf(tx, professionalId);
  const kind = periodKindOf(pro, features);
  const [manual, corrections] = await Promise.all([
    tx
      .select()
      .from(payrollAdjustments)
      .where(
        and(
          eq(payrollAdjustments.professionalId, professionalId),
          isNull(payrollAdjustments.closingId),
          eq(payrollAdjustments.source, "manual"),
        ),
      )
      .orderBy(payrollAdjustments.createdAt),
    pendingCorrections(tx, ownerId, today, professionalId),
  ]);
  const pending: DraftAdjustment[] = [
    ...manual.map((m) => ({ id: m.id, amountCents: m.amountCents, reason: m.reason, source: "manual" as const })),
    ...(corrections.get(professionalId) ?? []),
  ];
  const first = await firstOpenPeriod(tx, professionalId, lastEnd, today, kind, features.payrollAnchor);
  const terms = (await listTerms(tx)).get(professionalId);
  const { period, skipped } = terms
    ? await periodToPay(tx, professionalId, terms, first, today, kind, features.payrollAnchor)
    : { period: first, skipped: [] };
  return { ...(await draftPeriod(tx, professionalId, pro.name, ownerId, today, period, pending)), skipped };
}

async function draftPeriod(
  tx: Tx,
  professionalId: string,
  name: string,
  ownerId: string | null,
  today: string,
  period: Period,
  adjustments: DraftAdjustment[],
): Promise<ProClosingPreview> {
  const [{ rows, terms, figures }, details] = await Promise.all([
    periodFigures(tx, period, ownerId, undefined, professionalId),
    detailsByPro(tx, period),
  ]);
  const base = { professionalId, period, closable: isClosable(period, today), skipped: [] };
  const t = terms.get(professionalId);
  if (!t) return { ...base, line: null };
  const row = rows.find((r) => r.professionalId === professionalId);
  const adjustCents = adjustments.reduce((s, a) => s + a.amountCents, 0);
  const f = figures.get(professionalId) ?? { shareCents: 0, rentCents: 0, heldCents: 0 };
  // Fica sem linha quem não tem nada a acertar: aluguel ainda não cobrado, sem recebido nem parte, ajustes que se anulam
  const keep = adjustCents !== 0 || hasActivity(t.bond, row?.receivedCents ?? 0, f);
  if (!keep) return { ...base, line: null };
  return {
    ...base,
    line: {
      professionalId,
      name,
      bond: t.bond,
      appointments: row?.services ?? 0,
      receivedCents: row?.receivedCents ?? 0,
      shareCents: f.shareCents,
      rentCents: f.rentCents,
      heldCents: f.heldCents,
      salaryCents: t.bond === "employee" ? t.salaryCents : null,
      adjustments,
      adjustCents,
      ...lineTotal({ bond: t.bond, ...f, adjustCents }),
      detail: details.get(professionalId) ?? { services: [], days: [] },
    },
  };
}

/** As prévias com linha de todas as profissionais (fora a dona), cada uma no seu período. */
export async function openDrafts(tx: Tx, ownerId: string | null, today: string): Promise<ProClosingPreview[]> {
  const pros = await tx
    .select({ id: professionals.id })
    .from(professionals)
    .orderBy(professionals.position, professionals.createdAt);
  const drafts: ProClosingPreview[] = [];
  for (const p of pros) {
    const d = await draftOpenPeriodFor(tx, p.id, ownerId, today);
    if (d?.line) drafts.push(d);
  }
  return drafts;
}

/** O "A pagar à equipe" da Gestão: `openDrafts` somado. Null com a comissão desligada. */
export async function draftOpenPeriod(
  tx: Tx,
  ownerId: string | null,
  today: string,
): Promise<ClosingPreview | null> {
  const features = await getFeatures(tx);
  if (!features.commissionEnabled) return null;
  const drafts = await openDrafts(tx, ownerId, today);
  const lines = drafts.map((d) => d.line!);
  // O período mostrado é o que termina primeiro; sem linha, o do salão
  const period =
    drafts.map((d) => d.period).sort((a, b) => a.end.localeCompare(b.end))[0] ??
    nextOpenPeriod(null, today, features.payrollPeriod, features.payrollAnchor, null);
  return {
    period,
    lines,
    totalPayCents: lines.filter((l) => l.direction === "pay").reduce((s, l) => s + l.totalCents, 0),
    closable: drafts.some((d) => d.closable),
  };
}

/**
 * Os períodos de fechamento que Meus números usa: o em aberto, o último fechado e o antes dele (a comparação do
 * "Anterior"). Só lê os dois últimos fechamentos, sem calcular linhas. Null com a comissão desligada.
 */
export async function payrollPeriodsOf(
  tx: Tx,
  today: string,
  professionalId: string,
): Promise<{ open: Period; last: Period | null; beforeLast: Period | null } | null> {
  const features = await getFeatures(tx);
  if (!features.commissionEnabled) return null;
  const [pro] = await tx
    .select({ payrollPeriod: professionals.payrollPeriod })
    .from(professionals)
    .where(eq(professionals.id, professionalId));
  const [last, beforeLast] = await tx
    .select({ start: payrollClosings.periodStart, end: payrollClosings.periodEnd })
    .from(payrollClosings)
    .where(coveringPro(professionalId))
    .orderBy(desc(payrollClosings.periodEnd))
    .limit(2);
  const kind = periodKindOf({ payrollPeriod: pro?.payrollPeriod ?? null }, features);
  return {
    open: await firstOpenPeriod(tx, professionalId, last?.end ?? null, today, kind, features.payrollAnchor),
    last: last ?? null,
    beforeLast: beforeLast ?? null,
  };
}

export type MyReceipts = {
  /** "dez": o mês de `receivedCents` */
  month: string;
  /** O que caiu na conta dela no mês (menos o devolvido); só ela vê */
  receivedCents: number;
  pixKey: string | null;
  rentCents: number | null;
  rentPeriod: Terms["rentPeriod"];
  /** Aluguéis fechados e ainda não pagos ao salão */
  due: { lineId: string; cents: number; periodLabel: string }[];
};

/** "Meus recebimentos" de quem aluga; null nos outros vínculos. `professionalId` vem sempre do login. */
export async function myReceiptsOf(tx: Tx, professionalId: string, today: string): Promise<MyReceipts | null> {
  const [pro] = await tx
    .select({
      bond: professionals.bond,
      method: professionals.payoutMethod,
      details: professionals.payoutDetails,
      rentCents: professionals.rentCents,
      rentPeriod: professionals.rentPeriod,
    })
    .from(professionals)
    .where(eq(professionals.id, professionalId));
  if (pro?.bond !== "rent") return null;
  const [from] = dayRange(`${today.slice(0, 7)}-01`);
  const to = dayRange(monthEnd(today))[1];
  // Mesma leitura do Movimentos: o desfeito (e a linha que desfaz) não conta, o devolvido sai
  const [sum] = (await tx.execute(sql`
    select coalesce(sum(case when l.kind = 'refund' then -l.amount_cents else l.amount_cents end), 0)::int as cents
    from client_ledger l join appointments a on a.id = l.appointment_id
    where a.professional_id = ${professionalId} and l.payee = 'professional' and l.kind in ('payment', 'refund')
      and l.reverses_id is null and l.amount_cents > 0
      and not exists (select 1 from client_ledger r where r.reverses_id = l.id)
      and l.occurred_at >= ${from.toISOString()}::timestamptz and l.occurred_at < ${to.toISOString()}::timestamptz`)) as unknown as {
    cents: number;
  }[];
  const due = await tx
    .select({
      lineId: payrollLines.id,
      cents: payrollLines.totalCents,
      start: payrollClosings.periodStart,
      end: payrollClosings.periodEnd,
    })
    .from(payrollLines)
    .innerJoin(payrollClosings, eq(payrollClosings.id, payrollLines.closingId))
    .where(
      and(
        eq(payrollLines.professionalId, professionalId),
        eq(payrollLines.status, "due"),
        eq(payrollLines.direction, "receive"),
      ),
    )
    .orderBy(payrollClosings.periodStart);
  return {
    month: periodLabel({ start: today, end: today }, today).split(" ")[1]!,
    receivedCents: sum?.cents ?? 0,
    pixKey: pro.method === "pix" ? pro.details : null,
    rentCents: pro.rentCents,
    rentPeriod: pro.rentPeriod,
    due: due.map((l) => ({ lineId: l.lineId, cents: l.cents, periodLabel: periodLabel(l, today) })),
  };
}

/** Aluguel de cada profissional num período de fechamento (a regra do fechamento: mês e semana cobrados uma vez). */
export async function closingRentsOf(tx: Tx, p: Period): Promise<Map<string, number>> {
  const [terms, days] = await Promise.all([listTerms(tx), workedDaysByPro(tx, p)]);
  return new Map([...terms].map(([id, t]) => [id, rentForClosing(t, p, days.get(id) ?? [])]));
}

/** Aluguel de uma profissional num período de fechamento (mesma regra de `closingRentsOf`). */
export async function closingRentOf(tx: Tx, professionalId: string, p: Period): Promise<number> {
  return (await closingRentsOf(tx, p)).get(professionalId) ?? 0;
}

/** Prévia do período em aberto. Só a dona (`payroll.manage`); null com a comissão desligada. Gerente e profissional: erro FORBIDDEN. */
export async function previewClosing(me: PayrollActor): Promise<ClosingPreview | null> {
  if (!canAs(me, "payroll.manage")) throw new Error("FORBIDDEN");
  const ownerId = await ownerProfessionalOf(me.tenantId);
  return withTenant(me.tenantId, (tx) => draftOpenPeriod(tx, ownerId, todayStr()));
}

/**
 * Quem lê fechamentos: a dona vê tudo; a profissional, só a linha dela; gerente e login sem profissional não leem
 * (null). As queries abaixo recusam escopo null, então o gerente nunca recebe dinheiro mesmo se a página esquecer.
 */
export type ClosingScope = { professionalId?: string };
export function closingScope(me: Actor): ClosingScope | null {
  if (canAs(me, "payroll.manage")) return {};
  if (me.professionalId && canAs(me, "payroll.own", me.professionalId)) return { professionalId: me.professionalId };
  return null;
}

export type ClosingLine = {
  id: string;
  professionalId: string;
  name: string;
  bond: DraftLine["bond"];
  appointments: number;
  receivedCents: number;
  shareCents: number;
  rentCents: number;
  salaryCents: number | null;
  adjustCents: number;
  totalCents: number;
  direction: Direction;
  detail: DraftLine["detail"];
  status: "due" | "paid";
  paidAt: Date | null;
  paidMethod: string | null;
  note: string | null;
  receiptId: string | null;
  adjustments: { amountCents: number; reason: string; source: "manual" | "correction" }[];
};
export type ClosingRecord = {
  id: string;
  period: Period;
  closedAt: Date;
  status: "open" | "settled";
  lines: ClosingLine[];
};

async function loadClosings(
  tx: Tx,
  scope: ClosingScope,
  where: ReturnType<typeof and> | undefined,
  limit: number,
): Promise<ClosingRecord[]> {
  const closings = await tx
    .select()
    .from(payrollClosings)
    .where(where)
    .orderBy(desc(payrollClosings.periodStart))
    .limit(limit);
  if (closings.length === 0) return [];
  const ids = closings.map((c) => c.id);
  const lineRows = await tx
    .select({ line: payrollLines, name: professionals.displayName })
    .from(payrollLines)
    .innerJoin(professionals, eq(professionals.id, payrollLines.professionalId))
    .where(
      scope.professionalId
        ? and(inArray(payrollLines.closingId, ids), eq(payrollLines.professionalId, scope.professionalId))
        : inArray(payrollLines.closingId, ids),
    );
  const lineIds = lineRows.map((r) => r.line.id);
  const [adjs, receipts] = await Promise.all([
    tx
      .select()
      .from(payrollAdjustments)
      .where(
        scope.professionalId
          ? and(inArray(payrollAdjustments.closingId, ids), eq(payrollAdjustments.professionalId, scope.professionalId))
          : inArray(payrollAdjustments.closingId, ids),
      )
      .orderBy(payrollAdjustments.createdAt),
    lineIds.length
      ? tx
          .select({ id: payrollReceipts.id, lineId: payrollReceipts.lineId })
          .from(payrollReceipts)
          .where(inArray(payrollReceipts.lineId, lineIds))
      : Promise.resolve([]),
  ]);
  return closings
    .map((c) => ({
      id: c.id,
      period: { start: c.periodStart, end: c.periodEnd },
      closedAt: c.closedAt,
      status: c.status,
      lines: lineRows
        .filter((r) => r.line.closingId === c.id)
        .map(({ line: l, name }) => ({
          id: l.id,
          professionalId: l.professionalId,
          name,
          bond: l.bond as DraftLine["bond"],
          appointments: l.appointments,
          receivedCents: l.receivedCents,
          shareCents: l.shareCents,
          rentCents: l.rentCents,
          salaryCents: l.salaryCents,
          adjustCents: l.adjustCents,
          totalCents: l.totalCents,
          direction: l.direction,
          detail: l.detail as DraftLine["detail"],
          status: l.status,
          paidAt: l.paidAt,
          paidMethod: l.paidMethod,
          note: l.note,
          receiptId: receipts.find((r) => r.lineId === l.id)?.id ?? null,
          adjustments: adjs
            .filter((a) => a.closingId === c.id && a.professionalId === l.professionalId)
            .map((a) => ({ amountCents: a.amountCents, reason: a.reason, source: a.source })),
        })),
    }))
    .filter((c) => !scope.professionalId || c.lines.length > 0);
}

/** Últimos fechamentos (mais novo primeiro). Escopo da profissional: só os que têm linha dela, só com a linha dela. */
export async function listClosings(tx: Tx, scope: ClosingScope | null, limit = 12): Promise<ClosingRecord[]> {
  if (!scope) return [];
  // O filtro da profissional entra antes do limit, senão fechamentos sem linha dela gastariam a lista
  const hers = scope.professionalId
    ? sql`exists (select 1 from payroll_lines pl where pl.closing_id = ${payrollClosings.id} and pl.professional_id = ${scope.professionalId})`
    : undefined;
  return loadClosings(tx, scope, hers, limit);
}

/** Fechamentos com alguma linha ainda a acertar, de qualquer data (nada a pagar pode sumir da aba Equipe). Só a dona. */
export const listDueClosings = (tx: Tx): Promise<ClosingRecord[]> =>
  loadClosings(
    tx,
    {},
    sql`exists (select 1 from payroll_lines pl where pl.closing_id = ${payrollClosings.id} and pl.status = 'due')`,
    DUE_LIMIT,
  );

/** Fechamentos com pagamento registrado a partir de `from` (YYYY-MM-DD, fuso do salão). Só a dona. */
export const listPaidClosings = (tx: Tx, from: string): Promise<ClosingRecord[]> =>
  loadClosings(
    tx,
    {},
    sql`exists (select 1 from payroll_lines pl where pl.closing_id = ${payrollClosings.id} and pl.paid_at >= ${dayRange(from)[0].toISOString()}::timestamptz)`,
    DUE_LIMIT,
  );

/** Um fechamento. Id de outro salão (RLS), sem linha da profissional pedinte ou escopo null: null, sem vazar existência. */
export async function getClosing(tx: Tx, id: string, scope: ClosingScope | null): Promise<ClosingRecord | null> {
  if (!scope || !isUuid(id)) return null;
  return (await loadClosings(tx, scope, eq(payrollClosings.id, id), 1))[0] ?? null;
}
