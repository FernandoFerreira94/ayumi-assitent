import { and, asc, eq, gte, inArray, isNull, lt, notExists, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Tx } from "@/db/client";
import { appointments, clientLedger, tenants , professionals } from "@/db/schema";
import type { PaymentMethod } from "@/features/appointments/payment";
import {
  defaultPayee,
  type Payee,
  appointmentPaid,
  cancelOutcome,
  cardFeeCents,
  owedCents,
  sessionCover,
  walletBalance,
  type LedgerKind,
  type Move,
  type Outcome,
  type WalletPolicy,
} from "./rules";

/**
 * Carteira da cliente: leitura e gravação do extrato (`client_ledger`). Só insere; corrigir = anular.
 * Sempre dentro de `withTenant` (RLS) e, quando mexe em saldo, dentro do `lockTenant` de quem chama.
 */

/** Motivo do pagamento que o app grava sozinho ao concluir (o que faltava). Sair de concluído anula só esses. */
export const AUTO_DONE_REASON = "Recebido ao concluir";

/**
 * Quanto do atendimento já está pago, em SQL (mesma regra de `rules.appointmentPaid`), para as listas da agenda
 * e do Financeiro sem buscar o extrato inteiro. `paidCentsOf` serve ao SQL cru (claims do worker).
 */
export const paidCentsOf = (id: SQL, payee?: "salon" | "professional") => sql`coalesce((
  select sum(case when l.kind in ('payment', 'credit_use', 'session_reserve') then l.amount_cents
                  when l.kind in ('refund', 'credit_in', 'retained', 'session_return') then -l.amount_cents else 0 end)
  from client_ledger l where l.appointment_id = ${id}${payee ? sql` and l.payee = ${payee}` : sql``}
), 0)`;

export const paidCentsSql = sql<number>`${paidCentsOf(sql`${appointments.id}`)}`.mapWith(Number);

/** Quanto a sessão do pacote cobre do atendimento, em SQL (mesma regra de `rules.sessionCover`). */
export const sessionCoverOf = (id: SQL) => sql`coalesce((
  select sum(case when l.kind = 'session_reserve' then l.amount_cents
                  when l.kind = 'session_return' then -l.amount_cents else 0 end)
  from client_ledger l where l.appointment_id = ${id}
), 0)`;

/** Coluna "o que a cliente deve" (preço menos a sessão do pacote), para os selects que decidem "sinal" x "pagamento". */
export const owedCentsSql = sql<number>`greatest(0, ${appointments.priceCents} - ${sessionCoverOf(sql`${appointments.id}`)})`.mapWith(
  Number,
);

/** Dinheiro que entrou no caixa no período (pagamentos menos devoluções), pela data do movimento. */
export async function cashInRange(tx: Tx, [from, to]: [Date, Date]): Promise<number> {
  const [r] = await tx
    .select({
      cents: sql<number>`coalesce(sum(case when ${clientLedger.kind} = 'payment' then ${clientLedger.amountCents}
        when ${clientLedger.kind} = 'refund' then -${clientLedger.amountCents} else 0 end), 0)`.mapWith(Number),
    })
    .from(clientLedger)
    .where(and(gte(clientLedger.occurredAt, from), lt(clientLedger.occurredAt, to)));
  return r?.cents ?? 0;
}

/** Taxa de cartão gravada nos pagamentos do período (anulações já negativas), pela data do movimento. */
export async function feesInRange(tx: Tx, [from, to]: [Date, Date]): Promise<number> {
  const [r] = await tx
    .select({ cents: sql<number>`coalesce(sum(${clientLedger.feeCents}), 0)`.mapWith(Number) })
    .from(clientLedger)
    .where(and(gte(clientLedger.occurredAt, from), lt(clientLedger.occurredAt, to)));
  return r?.cents ?? 0;
}

/** Movimentos da cliente, do mais velho ao mais novo. */
export function clientMoves(tx: Tx, clientId: string) {
  return tx
    .select({
      id: clientLedger.id,
      kind: clientLedger.kind,
      amountCents: clientLedger.amountCents,
      sessions: clientLedger.sessions,
      appointmentId: clientLedger.appointmentId,
      method: clientLedger.method,
      reason: clientLedger.reason,
      reversesId: clientLedger.reversesId,
      clientPackageId: clientLedger.clientPackageId,
      occurredAt: clientLedger.occurredAt,
    })
    .from(clientLedger)
    .where(eq(clientLedger.clientId, clientId))
    .orderBy(asc(clientLedger.occurredAt), asc(clientLedger.createdAt));
}

/** Movimentos de dinheiro de um ou mais atendimentos (para "pago R$ X de R$ Y"). */
export function appointmentMoves(tx: Tx, appointmentIds: string[]): Promise<Move[]> {
  if (!appointmentIds.length) return Promise.resolve([]);
  return tx
    .select({
      kind: clientLedger.kind,
      amountCents: clientLedger.amountCents,
      appointmentId: clientLedger.appointmentId,
    })
    .from(clientLedger)
    .where(inArray(clientLedger.appointmentId, appointmentIds));
}

/** Movimentos ainda valendo (não anulados) de um atendimento, dos tipos pedidos; `only` filtra mais. */
/** Quanto do que a cliente pagou virou crédito ao cancelar este horário (vai no aviso de cancelamento). */
export async function creditFromAppointment(tx: Tx, appointmentId: string): Promise<number> {
  return (await liveMoves(tx, appointmentId, ["credit_in"])).reduce((s, m) => s + m.amountCents, 0);
}

async function liveMoves(tx: Tx, appointmentId: string, kinds: LedgerKind[], only?: SQL) {
  const rev = alias(clientLedger, "rev");
  return tx
    .select()
    .from(clientLedger)
    .where(
      and(
        eq(clientLedger.appointmentId, appointmentId),
        inArray(clientLedger.kind, kinds),
        isNull(clientLedger.reversesId),
        notExists(tx.select({ id: rev.id }).from(rev).where(eq(rev.reversesId, clientLedger.id))),
        only,
      ),
    );
}

/** O horário usa sessão de pacote (vale para o resumo dizer se a falta consome a sessão). */
export const temSessaoReservada = async (tx: Tx, appointmentId: string): Promise<boolean> =>
  (await liveMoves(tx, appointmentId, ["session_reserve"])).length > 0;

export const livePayments = (tx: Tx, appointmentId: string, only?: SQL) => liveMoves(tx, appointmentId, ["payment"], only);

/** Motivo da anulação feita pelo "Desfazer" das últimas ações: só essas podem ser refeitas. */
export const UNDO_PAYMENT_REASON = "Pagamento desfeito";

/** Anula movimentos: cada um ganha uma linha negativa apontando para ele; nada é apagado. */
async function reverseMoves(
  tx: Tx,
  rows: Awaited<ReturnType<typeof liveMoves>>,
  reason: string,
  createdBy?: string | null,
) {
  if (!rows.length) return;
  await tx.insert(clientLedger).values(
    rows.map((m) => ({
      tenantId: m.tenantId,
      clientId: m.clientId,
      appointmentId: m.appointmentId,
      clientPackageId: m.clientPackageId,
      kind: m.kind,
      amountCents: -m.amountCents,
      sessions: -m.sessions,
      feeCents: -m.feeCents,
      method: m.method,
      reason,
      reversesId: m.id,
      payee: m.payee,
      saleId: m.saleId,
      createdBy: createdBy ?? null,
    })),
  );
}

/** Anula um único pagamento. false se ele já não valia. */
export async function reversePayment(tx: Tx, ledgerId: string, createdBy: string | null): Promise<boolean> {
  const [row] = await tx
    .select({ appointmentId: clientLedger.appointmentId })
    .from(clientLedger)
    .where(eq(clientLedger.id, ledgerId));
  if (!row?.appointmentId) return false;
  const live = await livePayments(tx, row.appointmentId, eq(clientLedger.id, ledgerId));
  await reverseMoves(tx, live, UNDO_PAYMENT_REASON, createdBy);
  return live.length > 0;
}

/** Anula tudo o que uma venda gravou no extrato, com ou sem atendimento (o excedente vira crédito sem horário). */
export async function reverseSalePayments(tx: Tx, saleId: string, createdBy: string | null, reason: string) {
  const rev = alias(clientLedger, "rev");
  const live = await tx
    .select()
    .from(clientLedger)
    .where(
      and(
        eq(clientLedger.saleId, saleId),
        eq(clientLedger.kind, "payment"),
        isNull(clientLedger.reversesId),
        notExists(tx.select({ id: rev.id }).from(rev).where(eq(rev.reversesId, clientLedger.id))),
      ),
    );
  await reverseMoves(tx, live, reason, createdBy);
}

/** Soma dos pagamentos valendo do atendimento. */
export async function livePaidCents(tx: Tx, appointmentId: string) {
  return (await livePayments(tx, appointmentId)).reduce((t, m) => t + m.amountCents, 0);
}

/** Forma do último pagamento valendo do atendimento (null = sem pagamento ou sem forma, como o crédito). */
export async function lastPaymentMethod(tx: Tx, appointmentId: string): Promise<PaymentMethod | null> {
  const moves = await livePayments(tx, appointmentId);
  const last = moves.sort((x, y) => x.createdAt.getTime() - y.createdAt.getTime()).at(-1);
  return last?.method ?? null;
}

/** Parte do pago de um atendimento que é só a baixa automática de "concluir" (não é dinheiro que entrou de fato). */
export async function autoDonePaidCents(tx: Tx, appointmentId: string) {
  return (await livePayments(tx, appointmentId, eq(clientLedger.reason, AUTO_DONE_REASON))).reduce(
    (t, m) => t + m.amountCents,
    0,
  );
}

async function bondOfAppointment(tx: Tx, appointmentId: string) {
  const [a] = await tx
    .select({ bond: professionals.bond })
    .from(appointments)
    .innerJoin(professionals, eq(professionals.id, appointments.professionalId))
    .where(eq(appointments.id, appointmentId));
  return a?.bond ?? null;
}

/**
 * De quem é o dinheiro que sai do atendimento (crédito, sinal retido): do salão enquanto o que ele recebeu cobre;
 * senão de quem aluga. Sem isso o "segurado pelo salão" ficaria negativo.
 */
export async function moneyPayee(tx: Tx, appointmentId: string, cents: number): Promise<Payee> {
  const live = await livePayments(tx, appointmentId);
  const salon = live.filter((m) => m.payee === "salon").reduce((t, m) => t + m.amountCents, 0);
  return salon < cents && live.some((m) => m.payee === "professional") ? "professional" : "salon";
}

/**
 * Grava um pagamento da cliente (com atendimento = pago nele; sem = entra no crédito). Com `externalId`
 * (pagamento do Mercado Pago), repetir não grava de novo; devolve se gravou.
 */
export async function recordPayment(
  tx: Tx,
  input: {
    tenantId: string;
    clientId: string;
    appointmentId: string | null;
    amountCents: number;
    method: PaymentMethod | null;
    createdBy?: string | null;
    occurredAt?: Date;
    reason?: string | null;
    externalId?: string;
    /** Venda de produtos que gerou o pagamento (0177) */
    saleId?: string;
    /** Sem isso vale `defaultPayee`. "professional" só em atendimento de quem aluga. */
    payee?: Payee;
  },
): Promise<boolean> {
  if (input.amountCents <= 0) return false;
  const bond = input.appointmentId ? await bondOfAppointment(tx, input.appointmentId) : null;
  if (input.payee === "professional" && bond !== "rent") throw new Error("PAYEE_NOT_ALLOWED");
  const payee = input.payee ?? defaultPayee(bond ?? "", input.externalId ? "salon_mp" : "in_person");
  // A taxa vale a do momento do pagamento: fica gravada na linha e trocar a taxa depois não a altera
  const [t] = await tx.select({ feeBps: tenants.cardFeeBps }).from(tenants).where(eq(tenants.id, input.tenantId));
  const feeCents = cardFeeCents(input.amountCents, input.method, t?.feeBps ?? 0, !!input.externalId);
  const rows = await tx
    .insert(clientLedger)
    .values({
      tenantId: input.tenantId,
      clientId: input.clientId,
      appointmentId: input.appointmentId,
      kind: "payment",
      amountCents: input.amountCents,
      feeCents,
      method: input.method,
      reason: input.reason ?? null,
      createdBy: input.createdBy ?? null,
      occurredAt: input.occurredAt ?? new Date(),
      externalId: input.externalId ?? null,
      saleId: input.saleId ?? null,
      payee,
    })
    .onConflictDoNothing({ target: clientLedger.externalId })
    .returning({ id: clientLedger.id });
  return rows.length > 0;
}

/**
 * Anula os pagamentos ainda valendo de um atendimento (desmarcar "pago", trocar sinal/forma, sair de concluído).
 * Cada um ganha uma linha negativa apontando para ele; nada é apagado. `onlyAuto` anula só o "Recebido ao concluir".
 */
export async function reverseAppointmentPayments(
  tx: Tx,
  appointmentId: string,
  createdBy?: string | null,
  opts: { onlyAuto?: boolean; reason?: string } = {},
) {
  const live = await livePayments(
    tx,
    appointmentId,
    opts.onlyAuto ? eq(clientLedger.reason, AUTO_DONE_REASON) : undefined,
  );
  await reverseMoves(tx, live, opts.reason ?? "Pagamento desmarcado", createdBy);
}

/** Quanto do atendimento está pago agora (pagamentos e crédito usado, menos o que saiu dele). */
export async function appointmentPaidCents(tx: Tx, appointmentId: string) {
  return appointmentPaid(await appointmentMoves(tx, [appointmentId]), appointmentId);
}

/** O que a cliente deve do atendimento agora: preço menos o que a sessão do pacote cobre. */
export async function appointmentOwedCents(tx: Tx, appointmentId: string, priceCents: number) {
  return owedCents(priceCents, sessionCover(await appointmentMoves(tx, [appointmentId]), appointmentId));
}

/** Crédito da cliente agora (soma do extrato). */
export async function clientBalance(tx: Tx, clientId: string) {
  return walletBalance(await clientMoves(tx, clientId));
}

/** Usa o crédito da cliente num atendimento (no máximo `upTo`). Devolve quanto usou. */
export async function useCredit(
  tx: Tx,
  input: { tenantId: string; clientId: string; appointmentId: string; upTo: number; createdBy?: string | null },
) {
  const amount = Math.min(input.upTo, await clientBalance(tx, input.clientId));
  if (amount <= 0) return 0;
  await tx.insert(clientLedger).values({
    tenantId: input.tenantId,
    clientId: input.clientId,
    appointmentId: input.appointmentId,
    kind: "credit_use",
    amountCents: amount,
    reason: "Crédito usado no agendamento",
    createdBy: input.createdBy ?? null,
  });
  return amount;
}

const CLOSED = new Set(["cancelled", "no_show"]);

/**
 * Carteira quando o status muda (D1/D2). Cancelar ou faltar: o que foi pago vira crédito da cliente, menos o
 * sinal que fica para o salão quando a política manda (Ajustes > Pagamentos). Sair de cancelado/faltou anula
 * esse acerto, e o pago volta para o atendimento. Devolve o acerto feito (null quando nada mudou de lugar).
 */
export async function settleStatusChange(
  tx: Tx,
  a: { id: string; tenantId: string; clientId: string; startsAt: Date; priceCents: number },
  prev: string,
  next: string,
  now: Date = new Date(),
  createdBy?: string | null,
): Promise<Outcome | null> {
  if (prev === next) return null;
  if (CLOSED.has(prev))
    await reverseMoves(
      tx,
      await liveMoves(tx, a.id, ["credit_in", "retained", "session_return"]),
      "Voltou para a agenda",
      createdBy,
    );
  if (!CLOSED.has(next)) return null;
  const policy = await getWalletSettings(tx);
  // Sessão de pacote: volta para o pacote ao cancelar; na falta, depende da política. Não vira dinheiro.
  const reserves = await liveMoves(tx, a.id, ["session_reserve"]);
  const pkgValue = reserves.reduce((t, m) => t + m.amountCents, 0);
  const paid = (await appointmentPaidCents(tx, a.id)) - pkgValue;
  const sessionBack = reserves.length > 0 && (next === "cancelled" || !policy.noShowUsesSession);
  if (sessionBack)
    await tx.insert(clientLedger).values(
      reserves.map((m) => ({
        tenantId: m.tenantId,
        clientId: m.clientId,
        appointmentId: m.appointmentId,
        clientPackageId: m.clientPackageId,
        kind: "session_return" as const,
        amountCents: m.amountCents,
        sessions: m.sessions,
        reason: next === "no_show" ? "Faltou: sessão devolvida" : "Cancelou: sessão devolvida",
        createdBy: createdBy ?? null,
      })),
    );
  if (paid <= 0) return reserves.length ? { toCredit: 0, retained: 0, sessionBack, late: false } : null;
  const out = cancelOutcome({
    policy,
    status: next as "cancelled" | "no_show",
    startsAt: a.startsAt,
    at: now,
    totalCents: Math.max(0, a.priceCents - pkgValue),
    paidCents: paid,
  });
  const base = { tenantId: a.tenantId, clientId: a.clientId, appointmentId: a.id, createdBy: createdBy ?? null };
  const rows = [
    {
      ...base,
      kind: "credit_in" as const,
      amountCents: out.toCredit,
      reason: next === "no_show" ? "Faltou" : "Cancelou",
    },
    {
      ...base,
      kind: "retained" as const,
      amountCents: out.retained,
      reason: next === "no_show" ? "Sinal da falta" : "Sinal do cancelamento em cima da hora",
    },
  ].filter((r) => r.amountCents > 0);
  const payee = rows.length ? await moneyPayee(tx, a.id, out.toCredit + out.retained) : "salon";
  if (rows.length) await tx.insert(clientLedger).values(rows.map((r) => ({ ...r, payee })));
  return { ...out, sessionBack };
}

/** Devolve dinheiro do crédito da cliente (estorno manual). No máximo o crédito que ela tem. */
export async function refundCredit(
  tx: Tx,
  input: {
    tenantId: string;
    clientId: string;
    amountCents: number;
    method: PaymentMethod | null;
    reason?: string | null;
    createdBy?: string | null;
    payee?: Payee;
  },
): Promise<"ok" | "too_much"> {
  if (input.amountCents <= 0 || input.amountCents > (await clientBalance(tx, input.clientId))) return "too_much";
  await tx.insert(clientLedger).values({
    tenantId: input.tenantId,
    clientId: input.clientId,
    appointmentId: null,
    kind: "refund",
    amountCents: input.amountCents,
    method: input.method,
    reason: input.reason || "Devolvido ao cliente",
    payee: input.payee ?? "salon",
    createdBy: input.createdBy ?? null,
  });
  return "ok";
}

export type WalletSettings = WalletPolicy & { pixKey: string | null; cardFeeBps: number };

/** Política do salão (Ajustes > Pagamentos). */
export async function getWalletSettings(tx: Tx): Promise<WalletSettings> {
  const [t] = await tx
    .select({
      depositPct: tenants.depositPct,
      cancelNoticeHours: tenants.cancelNoticeHours,
      lateCancelKeepsDeposit: tenants.lateCancelKeepsDeposit,
      noShowKeepsDeposit: tenants.noShowKeepsDeposit,
      noShowUsesSession: tenants.noShowUsesSession,
      packageValidDays: tenants.packageValidDays,
      pixKey: tenants.pixKey,
      cardFeeBps: tenants.cardFeeBps,
    })
    .from(tenants);
  if (!t) throw new Error("estúdio não encontrado");
  return t;
}

export const saveWalletSettings = (tx: Tx, tenantId: string, s: WalletSettings) =>
  tx
    .update(tenants)
    .set({
      depositPct: s.depositPct,
      cancelNoticeHours: s.cancelNoticeHours,
      lateCancelKeepsDeposit: s.lateCancelKeepsDeposit,
      noShowKeepsDeposit: s.noShowKeepsDeposit,
      noShowUsesSession: s.noShowUsesSession,
      packageValidDays: s.packageValidDays,
      pixKey: s.pixKey,
      cardFeeBps: s.cardFeeBps,
    })
    .where(eq(tenants.id, tenantId));

/** Só a chave Pix (tela de Agendamento online), sem reenviar as regras de Pagamentos. */
export const savePixKey = (tx: Tx, tenantId: string, pixKey: string) =>
  tx.update(tenants).set({ pixKey }).where(eq(tenants.id, tenantId));

/** Só o percentual do sinal. O banco aceita de 5 a 100. */
export const saveDepositPct = (tx: Tx, tenantId: string, depositPct: number) =>
  tx.update(tenants).set({ depositPct }).where(eq(tenants.id, tenantId));
