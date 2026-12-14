import "server-only";
import { and, desc, eq, gte, inArray, isNotNull, isNull, sql, or } from "drizzle-orm";
import { isUuid } from "@/lib/uuid";
import { withTenant, type Tx } from "@/db/client";
import { payrollAdjustments, payrollClosings, payrollLines, payrollReceipts, professionals } from "@/db/schema";
import { getFeatures } from "@/features/salon/features";
import { commissionsInRange } from "@/features/team/commission";
import { ownerProfessionalOf } from "@/features/team/commission-server";
import { listTerms } from "@/features/team/core";
import type { Terms } from "@/features/team/terms";
import { canAs, type Actor } from "@/features/team/permissions";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { owedCents, lineTotal, type DraftAdjustment, type DraftLine, type Direction } from "./compute";
import { type PayrollPeriodKind, isClosable, nextOpenPeriod, periodLabel, type Period } from "./period";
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
 * Um período terminado sem nada a acertar é pulado quando um posterior tem linha: senão o que veio depois nunca
 * apareceria para pagar (nada fecha um período vazio sozinho).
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
  const periodAfter = (end: string | null) => nextOpenPeriod(end, today, kind, features.payrollAnchor);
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
  const draftOf = (period: Period) => draftPeriod(tx, professionalId, pro.name, ownerId, today, period, pending);

  const first = await draftOf(periodAfter(lastEnd));
  const skipped: Period[] = [];
  let draft = first;
  while (!draft.line && draft.closable) {
    skipped.push(draft.period);
    draft = await draftOf(periodAfter(draft.period.end));
  }
  return draft.line ? { ...draft, skipped } : first;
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
  // Fica sem linha quem não tem nada a acertar: aluguel ainda não cobrado, sem recebido nem parte, ajustes que se
  // anulam. Falta com sinal retido conta (recebido > 0 sem atendimento concluído).
  const keep =
    adjustCents !== 0 ||
    (t.bond === "rent" ? f.rentCents > 0 || f.heldCents !== 0 : (row?.receivedCents ?? 0) > 0 || f.shareCents !== 0);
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
    nextOpenPeriod(null, today, features.payrollPeriod, features.payrollAnchor);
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
  return {
    open: nextOpenPeriod(last?.end ?? null, today, periodKindOf({ payrollPeriod: pro?.payrollPeriod ?? null }, features), features.payrollAnchor),
    last: last ?? null,
    beforeLast: beforeLast ?? null,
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
