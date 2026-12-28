import { and, desc, eq, gte, inArray, isNotNull, isNull, lt, notInArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clientLedger, clients, depositProofs, paymentsOnline, services } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { paidCentsOf } from "@/features/wallet/core";
import { paidSales, payMethodOf } from "@/features/sales/core";
import { chargeKind, ledgerSource, type LedgerRow, type PayMove } from "./statement-rules";

/**
 * Movimentos do mês para a página Pagamentos. Três fontes, sem tabela nova:
 *  - extrato da carteira (`client_ledger`): pagamentos e devoluções do período, sem as correções (anulada + anulação);
 *  - cobranças do Mercado Pago (`payments_online`) ainda sem pagamento (aguardando/vencidas) que valeram no período;
 *  - sinal pedido pelo Pix próprio ainda não pago (horário sem cobrança online).
 * Roda dentro do `withTenant` (RLS).
 */
export async function loadStatement(tx: Tx, [from, to]: [Date, Date], now = new Date()): Promise<PayMove[]> {
  const rest = sql<number>`${appointments.priceCents} - ${paidCentsOf(sql`${appointments.id}`)}`.mapWith(Number);

  const ledger = await tx
    .select({
      id: clientLedger.id,
      kind: clientLedger.kind,
      cents: clientLedger.amountCents,
      method: clientLedger.method,
      reason: clientLedger.reason,
      externalId: clientLedger.externalId,
      clientPackageId: clientLedger.clientPackageId,
      appointmentId: clientLedger.appointmentId,
      occurredAt: clientLedger.occurredAt,
      clientId: clientLedger.clientId,
      clientName: clients.name,
      startsAt: appointments.startsAt,
      service: sql<string | null>`case when ${appointments.id} is null then null else ${serviceLabel} end`,
      rest: sql<number | null>`case when ${appointments.id} is null then null else ${rest} end`,
    })
    .from(clientLedger)
    .innerJoin(clients, eq(clients.id, clientLedger.clientId))
    .leftJoin(appointments, eq(appointments.id, clientLedger.appointmentId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        inArray(clientLedger.kind, ["payment", "refund"]),
        // O que caiu na conta de quem aluga não é movimento do salão
        eq(clientLedger.payee, "salon"),
        gte(clientLedger.occurredAt, from),
        lt(clientLedger.occurredAt, to),
        isNull(clientLedger.reversesId),
        sql`${clientLedger.amountCents} > 0`,
        sql`not exists (select 1 from client_ledger r where r.reverses_id = ${clientLedger.id})`,
      ),
    );

  const apptIds = [...new Set(ledger.map((r) => r.appointmentId).filter((x): x is string => !!x))];
  const proofs = apptIds.length
    ? await tx
        .select({ id: depositProofs.id, appointmentId: depositProofs.appointmentId })
        .from(depositProofs)
        .where(and(inArray(depositProofs.appointmentId, apptIds), inArray(depositProofs.status, ["confirmed", "accepted"])))
        .orderBy(desc(depositProofs.createdAt))
    : [];
  const proofOf = new Map<string, string>();
  for (const p of proofs) if (!proofOf.has(p.appointmentId)) proofOf.set(p.appointmentId, p.id);
  const proofSet = new Set(proofOf.keys());

  const moves: PayMove[] = ledger.map((r) => {
    const row = r as LedgerRow & typeof r;
    const source = ledgerSource(row, proofSet);
    return {
      id: `l:${r.id}`,
      kind: r.kind === "refund" ? "refund" : "paid",
      source,
      method: r.method ?? null,
      cents: r.cents,
      at: r.occurredAt,
      clientId: r.clientId,
      clientName: r.clientName,
      appointmentId: r.appointmentId,
      service: r.service,
      startsAt: r.startsAt ?? null,
      restCents: r.rest === null ? null : Math.max(0, Number(r.rest)),
      expiresAt: null,
      reason: r.reason,
      proofId: source === "proof" && r.appointmentId ? (proofOf.get(r.appointmentId) ?? null) : null,
    };
  });

  // Venda de produtos: só a parte dos produtos (a do serviço já veio do extrato acima)
  for (const v of await paidSales(tx, [from, to]))
    moves.push({
      id: `v:${v.id}`,
      kind: "paid",
      source: "sale",
      method: payMethodOf(v.method),
      cents: v.cents,
      at: v.paidAt,
      clientId: v.clientId ?? "",
      clientName: v.clientName ?? "Venda avulsa",
      appointmentId: null,
      service: v.summary,
      startsAt: null,
      restCents: null,
      expiresAt: null,
      reason: null,
      proofId: null,
      saleId: v.id,
    });

  // Mercado Pago: a cobrança mais nova de cada horário, sem pagamento, que valeu em algum momento do mês
  const charges = await tx
    .selectDistinctOn([paymentsOnline.appointmentId], {
      id: paymentsOnline.id,
      chargeKind: paymentsOnline.kind,
      status: paymentsOnline.status,
      cents: paymentsOnline.amountCents,
      createdAt: paymentsOnline.createdAt,
      expiresAt: paymentsOnline.expiresAt,
      appointmentId: paymentsOnline.appointmentId,
      clientId: clients.id,
      clientName: clients.name,
      startsAt: appointments.startsAt,
      apptStatus: appointments.status,
      service: serviceLabel,
      rest,
    })
    .from(paymentsOnline)
    .innerJoin(clients, eq(clients.id, paymentsOnline.clientId))
    .innerJoin(appointments, eq(appointments.id, paymentsOnline.appointmentId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(and(lt(paymentsOnline.createdAt, to), gte(paymentsOnline.expiresAt, from)))
    .orderBy(paymentsOnline.appointmentId, desc(paymentsOnline.createdAt));
  for (const c of charges) {
    const kind = chargeKind(c.status, c.expiresAt, now);
    if (!kind || c.apptStatus === "cancelled" || c.apptStatus === "no_show") continue;
    moves.push({
      id: `c:${c.id}`,
      kind,
      source: "mercadopago",
      method: null,
      cents: c.cents,
      at: c.createdAt,
      clientId: c.clientId,
      clientName: c.clientName,
      appointmentId: c.appointmentId,
      service: c.service,
      startsAt: c.startsAt,
      restCents: Math.max(0, c.rest),
      expiresAt: c.expiresAt,
      reason: null,
      proofId: null,
      chargeKind: c.chargeKind as Exclude<typeof c.chargeKind, "sale">,
    });
  }

  // Pix próprio: sinal pedido e ainda não pago (sem cobrança online para o horário)
  const paid = sql<number>`${paidCentsOf(sql`${appointments.id}`)}`.mapWith(Number);
  const asked = await tx
    .select({
      id: appointments.id,
      requested: appointments.depositRequestedCents,
      paid,
      createdAt: appointments.createdAt,
      clientId: appointments.clientId,
      clientName: clients.name,
      startsAt: appointments.startsAt,
      service: serviceLabel,
      rest,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .leftJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        isNotNull(appointments.depositRequestedCents),
        isNull(appointments.paidAt),
        notInArray(appointments.status, ["cancelled", "no_show", "done"]),
        lt(appointments.createdAt, to),
        gte(appointments.startsAt, from),
        sql`not exists (select 1 from payments_online p where p.appointment_id = ${appointments.id})`,
      ),
    );
  for (const a of asked) {
    const due = (a.requested ?? 0) - a.paid;
    if (due <= 0) continue;
    moves.push({
      id: `a:${a.id}`,
      kind: a.startsAt > now ? "waiting" : "expired",
      source: "pix_key",
      method: null,
      cents: due,
      at: a.createdAt,
      clientId: a.clientId,
      clientName: a.clientName,
      appointmentId: a.id,
      service: a.service,
      startsAt: a.startsAt,
      restCents: Math.max(0, a.rest),
      expiresAt: null,
      reason: null,
      proofId: null,
    });
  }
  return moves;
}

/**
 * Crédito guardado no estabelecimento: soma dos saldos positivos (mesma regra de `rules.walletEffect`, em SQL).
 */
export async function creditTotals(tx: Tx): Promise<{ cents: number; clients: number }> {
  const [r] = await tx.execute<{ cents: string | null; clients: string | null }>(sql`
    select coalesce(sum(b), 0) as cents, count(*) as clients from (
      select sum(case
        when kind = 'credit_in' then amount_cents
        when kind in ('credit_use', 'expire') then -amount_cents
        when appointment_id is null and client_package_id is null and kind = 'payment' then amount_cents
        when appointment_id is null and client_package_id is null and kind in ('refund', 'retained') then -amount_cents
        else 0 end) as b
      from client_ledger group by client_id
    ) s where b > 0`);
  return { cents: Number(r?.cents ?? 0), clients: Number(r?.clients ?? 0) };
}
