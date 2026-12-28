import { and, desc, eq, inArray, isNotNull, isNull, sql, type AnyColumn } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointmentRatings, appointments, clientLedger, clientPackages, clients, promotions, services } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import type { Status } from "@/features/appointments/schema";
import { clientMoves, paidCentsSql } from "@/features/wallet/core";
import { paidSales, payMethodOf } from "@/features/sales/core";
import { clientPackageList } from "@/features/wallet/packages";
import { walletBalance } from "@/features/wallet/rules";
import { HISTORY_PAGE, MONEY_KINDS, mergePage, type Cursor, type HistoryFilter, type MoneyKind } from "./history-rules";

export type VisitEvent = {
  type: "visit";
  id: string;
  at: Date;
  status: Status;
  service: string;
  /** Valores: null para quem não vê dinheiro de atendimento (gerente); a profissional vê os dos atendimentos dela */
  priceCents: number | null;
  discountCents: number | null;
  /** Extra do atendimento (migration 0068); 0 = sem extra */
  extraCents: number | null;
  extraLabel: string | null;
  paidCents: number | null;
  /** Falta/cancelamento: sinal que ficou para o estabelecimento e o que virou crédito (soma do extrato, anulações já descontadas); null para quem não vê dinheiro */
  retainedCents: number | null;
  creditInCents: number | null;
  /** Falta/cancelamento: a sessão do pacote voltou */
  sessionBack: boolean;
  depositRequestedCents: number | null;
  packageName: string | null;
  promotionName: string | null;
  notes: string | null;
  /** Nota que o cliente deu pelo link (1 a 5) */
  stars: number | null;
};
export type PackageEvent = {
  type: "package";
  id: string;
  at: Date;
  name: string;
  sessionsTotal: number;
  priceCents: number;
  expiresOn: string | null;
};
export type MoneyEvent = {
  type: "money";
  id: string;
  at: Date;
  kind: MoneyKind;
  amountCents: number;
  method: "pix" | "dinheiro" | "cartao" | null;
  reason: string | null;
  appointmentPriceCents: number | null;
  appointmentAt: Date | null;
  packageName: string | null;
};
/** Venda de produtos (só a parte dos produtos; a do serviço aparece no atendimento). */
export type SaleEvent = { type: "sale"; id: string; at: Date; summary: string; amountCents: number; method: "pix" | "dinheiro" | "cartao" };
export type HistoryEvent = VisitEvent | PackageEvent | MoneyEvent | SaleEvent;

/**
 * Quem olha o histórico. `professionalId`: só os atendimentos com ela (profissional). `salonMoney` false (gerente e
 * profissional): sem venda de pacote, sem dinheiro avulso e sem crédito; o dinheiro que aparece é o dos atendimentos
 * que ela vê. Padrão: a dona, tudo como antes.
 */
export type HistoryView = { professionalId?: string; salonMoney: boolean };
export const OWNER_VIEW: HistoryView = { salonMoney: true };

/**
 * Vê valores de atendimento (preço, pago, desconto, sinal e as linhas de pagamento): a dona, e a profissional nos
 * atendimentos dela (`finance.own`). A gerente não: o histórico dela sai sem nenhum valor.
 */
export const seesVisitMoney = (view: HistoryView) => view.salonMoney || !!view.professionalId;

const ofProfessional = (professionalId: string | undefined) =>
  professionalId ? eq(appointments.professionalId, professionalId) : undefined;

/** Antes do cursor na ordem "mais novo primeiro" (instante, depois id). */
const before = (at: AnyColumn, id: AnyColumn, c: Cursor | null) =>
  c ? sql`(${at}, ${id}) < (${c.at.toISOString()}::timestamptz, ${c.id}::uuid)` : undefined;

/** Soma de um tipo de movimento do atendimento no extrato (anulação = mesmo tipo com valor negativo). */
const ledgerSumSql = (kind: string, column: "amount_cents" | "sessions") =>
  sql<number>`coalesce((select sum(l.${sql.raw(column)}) from client_ledger l
    where l.appointment_id = ${appointments.id} and l.kind = ${kind}), 0)`.mapWith(Number);

function visits(tx: Tx, clientId: string, filter: HistoryFilter, c: Cursor | null, limit: number, view: HistoryView) {
  const where = and(
    eq(appointments.clientId, clientId),
    ofProfessional(view.professionalId),
    before(appointments.startsAt, appointments.id, c),
    filter === "no_show" ? eq(appointments.status, "no_show") : undefined,
    filter === "plans" ? isNotNull(appointments.clientPackageId) : undefined,
  );
  return tx
    .select({
      id: appointments.id,
      at: appointments.startsAt,
      status: appointments.status,
      service: serviceLabel,
      priceCents: appointments.priceCents,
      discountCents: appointments.discountCents,
      extraCents: appointments.extraCents,
      extraLabel: appointments.extraLabel,
      paidCents: paidCentsSql,
      retainedCents: ledgerSumSql("retained", "amount_cents"),
      creditInCents: ledgerSumSql("credit_in", "amount_cents"),
      sessionBackCount: ledgerSumSql("session_return", "sessions"),
      depositRequestedCents: appointments.depositRequestedCents,
      packageName: clientPackages.name,
      promotionName: promotions.name,
      notes: appointments.notes,
      stars: appointmentRatings.stars,
    })
    .from(appointments)
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .leftJoin(clientPackages, eq(clientPackages.id, appointments.clientPackageId))
    .leftJoin(promotions, eq(promotions.id, appointments.promotionId))
    .leftJoin(appointmentRatings, eq(appointmentRatings.appointmentId, appointments.id))
    .where(where)
    .orderBy(desc(appointments.startsAt), desc(appointments.id))
    .limit(limit)
    .then((rows) =>
      rows.map(({ sessionBackCount, ...r }): VisitEvent => ({
        type: "visit",
        ...r,
        sessionBack: sessionBackCount > 0,
        status: r.status as Status,
        // Sem valor de atendimento (gerente): nada de dinheiro sai do servidor
        ...(seesVisitMoney(view)
          ? {}
          : {
              priceCents: null,
              discountCents: null,
              extraCents: null,
              extraLabel: null,
              paidCents: null,
              retainedCents: null,
              creditInCents: null,
              depositRequestedCents: null,
            }),
      })),
    );
}

function packages(tx: Tx, clientId: string, c: Cursor | null, limit: number) {
  return tx
    .select({
      id: clientPackages.id,
      at: clientPackages.createdAt,
      name: clientPackages.name,
      sessionsTotal: clientPackages.sessionsTotal,
      priceCents: clientPackages.priceCents,
      expiresOn: clientPackages.expiresOn,
    })
    .from(clientPackages)
    .where(and(eq(clientPackages.clientId, clientId), before(clientPackages.createdAt, clientPackages.id, c)))
    .orderBy(desc(clientPackages.createdAt), desc(clientPackages.id))
    .limit(limit)
    .then((rows) => rows.map((r): PackageEvent => ({ type: "package", ...r })));
}

/**
 * Dinheiro da cliente. Anulações somem junto com o movimento anulado (os dois juntos dão zero).
 * `standaloneOnly`: só o que não pertence a um atendimento nem a uma venda de pacote (esses aparecem no próprio item).
 */
function money(tx: Tx, clientId: string, standaloneOnly: boolean, c: Cursor | null, limit: number, view: HistoryView) {
  return tx
    .select({
      id: clientLedger.id,
      at: clientLedger.occurredAt,
      kind: clientLedger.kind,
      amountCents: clientLedger.amountCents,
      method: clientLedger.method,
      reason: clientLedger.reason,
      appointmentPriceCents: appointments.priceCents,
      appointmentAt: appointments.startsAt,
      packageName: clientPackages.name,
    })
    .from(clientLedger)
    .leftJoin(appointments, eq(appointments.id, clientLedger.appointmentId))
    .leftJoin(clientPackages, eq(clientPackages.id, clientLedger.clientPackageId))
    .where(
      and(
        eq(clientLedger.clientId, clientId),
        inArray(clientLedger.kind, [...MONEY_KINDS]),
        isNull(clientLedger.reversesId),
        sql`not exists (select 1 from client_ledger r where r.reverses_id = ${clientLedger.id})`,
        standaloneOnly ? and(isNull(clientLedger.appointmentId), isNull(clientLedger.clientPackageId)) : undefined,
        // Sem o dinheiro do salão: só o que pertence a um atendimento que ela vê
        view.salonMoney ? undefined : and(isNotNull(clientLedger.appointmentId), ofProfessional(view.professionalId)),
        before(clientLedger.occurredAt, clientLedger.id, c),
      ),
    )
    .orderBy(desc(clientLedger.occurredAt), desc(clientLedger.id))
    .limit(limit)
    .then((rows) => rows.map((x): MoneyEvent => ({ type: "money", ...x, kind: x.kind as MoneyKind })));
}

async function sales(tx: Tx, clientId: string, c: Cursor | null, limit: number): Promise<SaleEvent[]> {
  const rows = await paidSales(tx, [new Date(0), c ? new Date(c.at.getTime() + 1) : new Date("9999-01-01")], { clientId });
  return rows
    .filter((r) => !c || r.paidAt < c.at || (r.paidAt.getTime() === c.at.getTime() && r.id < c.id))
    .slice(0, limit)
    .map((r) => ({ type: "sale", id: r.id, at: r.paidAt, summary: r.summary, amountCents: r.cents, method: payMethodOf(r.method) }));
}

/** Uma página da linha do tempo da cliente, do mais novo ao mais velho. */
export async function clientHistoryPage(
  tx: Tx,
  clientId: string,
  filter: HistoryFilter,
  cursor: Cursor | null,
  size = HISTORY_PAGE,
  view: HistoryView = OWNER_VIEW,
): Promise<{ items: HistoryEvent[]; next: string | null }> {
  const limit = size + 1;
  const lists: Promise<HistoryEvent[]>[] = [];
  if (filter !== "payments") lists.push(visits(tx, clientId, filter, cursor, limit, view));
  if (view.salonMoney && (filter === "all" || filter === "plans")) lists.push(packages(tx, clientId, cursor, limit));
  if (seesVisitMoney(view) && (filter === "all" || filter === "payments"))
    lists.push(money(tx, clientId, filter === "all", cursor, limit, view));
  if (view.salonMoney && (filter === "all" || filter === "payments")) lists.push(sales(tx, clientId, cursor, limit));
  return mergePage(await Promise.all(lists), size);
}

export type HistorySummary = {
  since: Date | null;
  done: number;
  noShows: number;
  cancelled: number;
  /** null: quem olha não vê o dinheiro da cliente (gerente) */
  spentCents: number | null;
  lastVisit: Date | null;
  next: Date | null;
  creditCents: number;
  plans: { name: string; left: number; total: number; expiresOn: string | null }[];
};

/**
 * Resumo do topo do histórico (números grandes). `null` = cliente não existe neste salão. Com `view.professionalId`,
 * só os atendimentos com ela (e o gasto é o dela); sem `salonMoney`, sem crédito no salão; gerente (sem
 * `professionalId` e sem `salonMoney`) também sem o gasto.
 */
export async function clientHistorySummary(
  tx: Tx,
  clientId: string,
  today: string,
  now = new Date(),
  view: HistoryView = OWNER_VIEW,
): Promise<HistorySummary | null> {
  const [client] = await tx
    .select({ createdAt: clients.createdAt })
    .from(clients)
    .where(eq(clients.id, clientId))
    .limit(1);
  if (!client) return null;
  const at = now.toISOString();
  const [[t], moves, pkgs] = await Promise.all([
    tx
      .select({
        done: sql<number>`count(*) filter (where ${appointments.status} = 'done')`.mapWith(Number),
        noShows: sql<number>`count(*) filter (where ${appointments.status} = 'no_show')`.mapWith(Number),
        cancelled: sql<number>`count(*) filter (where ${appointments.status} = 'cancelled')`.mapWith(Number),
        spent:
          sql<number>`coalesce(sum(${appointments.priceCents}) filter (where ${appointments.status} = 'done'), 0)`.mapWith(
            Number,
          ),
        first: sql<string | null>`min(${appointments.startsAt})`,
        last: sql<string | null>`max(${appointments.startsAt}) filter (where ${appointments.status} = 'done')`,
        next: sql<
          string | null
        >`min(${appointments.startsAt}) filter (where ${appointments.status} not in ('cancelled', 'done', 'no_show') and ${appointments.startsAt} >= ${at}::timestamptz)`,
      })
      .from(appointments)
      .where(and(eq(appointments.clientId, clientId), ofProfessional(view.professionalId))),
    view.salonMoney ? clientMoves(tx, clientId) : [],
    clientPackageList(tx, clientId, today),
  ]);
  const date = (v: string | null | undefined) => (v ? new Date(v) : null);
  const first = date(t?.first);
  return {
    since: first && first < client.createdAt ? first : client.createdAt,
    done: t?.done ?? 0,
    noShows: t?.noShows ?? 0,
    cancelled: t?.cancelled ?? 0,
    spentCents: view.salonMoney || view.professionalId ? (t?.spent ?? 0) : null,
    lastVisit: date(t?.last),
    next: date(t?.next),
    creditCents: walletBalance(moves),
    plans: pkgs
      .filter((p) => p.left > 0 && !p.expired)
      .map((p) => ({ name: p.name, left: p.left, total: p.sessionsTotal, expiresOn: p.expiresOn })),
  };
}
