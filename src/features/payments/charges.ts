import "server-only";
import { receiverForAppointment } from "./receiver";
import { createHash, randomBytes } from "node:crypto";
import { isUuid } from "@/lib/uuid";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clientLedger, clientPackages, paymentsOnline, tenants } from "@/db/schema";
import { activatePaidPackage } from "@/features/wallet/packages";
import { afterPaymentChange, depositPending } from "@/features/appointments/core";
import {
  appointmentPaidCents,
  autoDonePaidCents,
  recordPayment,
  reverseAppointmentPayments,
} from "@/features/wallet/core";
import { activeAccount } from "./accounts";
import { applySalePayment, mismatchSale, refundSale } from "./sale-charge";
import { chargeExpiry, decideConfirmation } from "./confirm-rules";
import type { MpPayment, PaymentGateway } from "./gateway";

export const hashLinkToken = (token: string) => createHash("sha256").update(token).digest("hex");
const LIVE = new Set(["pending_confirmation", "confirmed", "reschedule_requested"]);
export const MP_REASON = "Sinal pelo Mercado Pago";

/** Quanto vale o link do restante (o pagamento pode ser feito depois do horário, não há "2 h antes"). */
export const BALANCE_LINK_HOURS = 48;
export const BALANCE_REASON = "Restante pelo Mercado Pago";

/**
 * Ao remarcar para mais cedo, o link do sinal aberto não pode valer além de "2 h antes" do novo horário.
 * Só encurta: validade já menor fica como está.
 */
export async function clampOpenDepositCharge(tx: Tx, appointmentId: string, newStartsAt: Date): Promise<void> {
  const limit = new Date(newStartsAt.getTime() - 2 * 3_600_000);
  await tx
    .update(paymentsOnline)
    .set({ expiresAt: sql`least(${paymentsOnline.expiresAt}, ${limit.toISOString()}::timestamptz)` })
    .where(
      and(
        eq(paymentsOnline.appointmentId, appointmentId),
        eq(paymentsOnline.status, "open"),
        eq(paymentsOnline.kind, "deposit"),
      ),
    );
}

export type OpenCharge = { id: string; linkToken: string; amountCents: number; expiresAt: Date };

/**
 * Abre (ou reaproveita) a cobrança do sinal pedido de um horário. null quando o estabelecimento não usa o
 * Mercado Pago (`deposit_mode`), não falta sinal ou não dá tempo (`chargeExpiry` garante ao menos 30 min de validade).
 * Conta do Mercado Pago ativa é conferida por quem chama (`payOnlineFor`).
 * Reaproveitar troca o token do link (o antigo deixa de abrir): o banco só guarda o hash.
 */
export async function openCharge(
  tx: Tx,
  appointmentId: string,
  now = new Date(),
  opts: { maxExpiry?: Date } = {},
): Promise<OpenCharge | null> {
  const [a] = await tx
    .select({
      tenantId: appointments.tenantId,
      clientId: appointments.clientId,
      startsAt: appointments.startsAt,
      status: appointments.status,
      requested: appointments.depositRequestedCents,
    })
    .from(appointments)
    .where(eq(appointments.id, appointmentId));
  if (!a || !a.requested || !LIVE.has(a.status)) return null;
  // Quem aluga e tem Pix recebe direto: nenhuma cobrança pela conta do salão
  if ((await receiverForAppointment(tx, appointmentId))?.mode !== "mercadopago") return null;
  const amountCents = a.requested - (await appointmentPaidCents(tx, appointmentId));
  const base = chargeExpiry(a.startsAt, now);
  // Teto de validade (reserva do link público: 30 min); `chargeExpiry` já garante >= 30 min e o teto é now + 30 min
  const expiresAt = base && opts.maxExpiry && opts.maxExpiry < base ? opts.maxExpiry : base;
  if (amountCents <= 0 || !expiresAt) return null;
  const linkToken = randomBytes(24).toString("base64url");
  const [open] = await tx
    .select({ id: paymentsOnline.id, amountCents: paymentsOnline.amountCents, kind: paymentsOnline.kind })
    .from(paymentsOnline)
    .where(and(eq(paymentsOnline.appointmentId, appointmentId), eq(paymentsOnline.status, "open")));
  if (open && open.kind === "deposit" && open.amountCents === amountCents) {
    await tx
      .update(paymentsOnline)
      .set({ linkTokenHash: hashLinkToken(linkToken), expiresAt })
      .where(eq(paymentsOnline.id, open.id));
    return { id: open.id, linkToken, amountCents, expiresAt };
  }
  // Valor mudou (pagou parte por fora, editou o sinal): a antiga é cancelada e nasce outra
  if (open) await tx.update(paymentsOnline).set({ status: "cancelled" }).where(eq(paymentsOnline.id, open.id));
  const [c] = await tx
    .insert(paymentsOnline)
    .values({
      tenantId: a.tenantId,
      appointmentId,
      clientId: a.clientId,
      amountCents,
      linkTokenHash: hashLinkToken(linkToken),
      expiresAt,
    })
    .returning({ id: paymentsOnline.id });
  return { id: c.id, linkToken, amountCents, expiresAt };
}

/**
 * O que falta do atendimento para o link do restante: preço − o que já foi pago de verdade (sinal, crédito,
 * dinheiro). Atendimento concluído também vale: a baixa automática de "concluir" não é dinheiro recebido e é
 * desfeita quando o link é pago. 0 = não cabe link: não usa o Mercado Pago, horário cancelado, sinal pedido ainda
 * não pago (vale o link do sinal) ou não falta nada.
 */
export async function balanceDue(tx: Tx, appointmentId: string): Promise<number> {
  const [a] = await tx
    .select({ status: appointments.status, priceCents: appointments.priceCents })
    .from(appointments)
    .where(eq(appointments.id, appointmentId));
  if (!a || !(LIVE.has(a.status) || a.status === "done")) return 0;
  if ((await receiverForAppointment(tx, appointmentId))?.mode !== "mercadopago") return 0;
  if (a.status !== "done" && (await depositPending(tx, appointmentId))) return 0;
  const auto = a.status === "done" ? await autoDonePaidCents(tx, appointmentId) : 0;
  return Math.max(0, a.priceCents - ((await appointmentPaidCents(tx, appointmentId)) - auto));
}

/**
 * Abre (ou reaproveita) a cobrança do RESTANTE (`balanceDue`). Vale 48 h. Reaproveitar troca o token (o antigo
 * deixa de abrir); valor diferente cancela a aberta e abre outra. null = não cabe link.
 */
export async function openBalanceCharge(tx: Tx, appointmentId: string, now = new Date()): Promise<OpenCharge | null> {
  const amountCents = await balanceDue(tx, appointmentId);
  if (amountCents <= 0) return null;
  const [a] = await tx
    .select({ tenantId: appointments.tenantId, clientId: appointments.clientId })
    .from(appointments)
    .where(eq(appointments.id, appointmentId));
  if (!a) return null;
  const expiresAt = new Date(now.getTime() + BALANCE_LINK_HOURS * 3_600_000);
  const linkToken = randomBytes(24).toString("base64url");
  const [open] = await tx
    .select({ id: paymentsOnline.id, amountCents: paymentsOnline.amountCents, kind: paymentsOnline.kind })
    .from(paymentsOnline)
    .where(and(eq(paymentsOnline.appointmentId, appointmentId), eq(paymentsOnline.status, "open")));
  if (open && open.kind === "balance" && open.amountCents === amountCents) {
    await tx
      .update(paymentsOnline)
      .set({ linkTokenHash: hashLinkToken(linkToken), expiresAt })
      .where(eq(paymentsOnline.id, open.id));
    return { id: open.id, linkToken, amountCents, expiresAt };
  }
  if (open) await tx.update(paymentsOnline).set({ status: "cancelled" }).where(eq(paymentsOnline.id, open.id));
  const [c] = await tx
    .insert(paymentsOnline)
    .values({
      tenantId: a.tenantId,
      appointmentId,
      clientId: a.clientId,
      kind: "balance",
      amountCents,
      linkTokenHash: hashLinkToken(linkToken),
      expiresAt,
    })
    .returning({ id: paymentsOnline.id });
  return { id: c.id, linkToken, amountCents, expiresAt };
}

/** Cobrança pelo token do link (página da cliente). Só o hash é consultado. */
export async function chargeByToken(tx: Tx, linkToken: string) {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(linkToken)) return null;
  const [c] = await tx
    .select()
    .from(paymentsOnline)
    .where(eq(paymentsOnline.linkTokenHash, hashLinkToken(linkToken)));
  return c ?? null;
}

export type PayInput =
  | { method: "pix"; payerEmail: string }
  | {
      method: "cartao";
      cardToken: string;
      paymentMethodId: string;
      paymentType?: "credit_card" | "debit_card";
      payerEmail: string;
    };

/**
 * Gera o pagamento no Mercado Pago com o token do estabelecimento. Valor sempre o da cobrança (servidor).
 * Pix: guarda QR e copia e cola. Cartão aprovado na hora: já aplica.
 */
export async function payCharge(tx: Tx, gw: PaymentGateway, chargeId: string, input: PayInput, now = new Date()) {
  const [c] = await tx.select().from(paymentsOnline).where(eq(paymentsOnline.id, chargeId));
  if (!c || c.status !== "open" || c.expiresAt <= now) return { ok: false as const, code: "CHARGE_CLOSED" as const };
  const acc = await activeAccount(tx, c.tenantId, gw, now);
  if (!acc) return { ok: false as const, code: "NO_ACCOUNT" as const };
  const [t] = await tx
    .select({ name: tenants.name, card: tenants.acceptCard })
    .from(tenants)
    .where(eq(tenants.id, c.tenantId));
  if (input.method === "cartao" && !t?.card) return { ok: false as const, code: "CARD_OFF" as const };
  const noun = c.kind === "sale" ? "Produtos" : c.kind === "balance" ? "Restante" : "Sinal";
  let description = `${noun} · ${t?.name ?? "agendamento"}`.slice(0, 120);
  if (c.kind === "package" && c.clientPackageId) {
    const [pk] = await tx
      .select({ name: clientPackages.name })
      .from(clientPackages)
      .where(eq(clientPackages.id, c.clientPackageId));
    description = `Pacote · ${pk?.name ?? t?.name ?? "pacote"}`.slice(0, 120);
  }
  if (c.kind === "package_balance" && c.clientPackageId) {
    const [pk] = await tx
      .select({ name: clientPackages.name })
      .from(clientPackages)
      .where(eq(clientPackages.id, c.clientPackageId));
    description = `Restante do pacote · ${pk?.name ?? t?.name ?? "pacote"}`.slice(0, 120);
  }
  const p =
    input.method === "pix"
      ? await gw.createPix(acc.accessToken, {
          chargeId: c.id,
          amountCents: c.amountCents,
          description,
          payerEmail: input.payerEmail,
          expiresAt: c.expiresAt,
        })
      : await gw.createCard(acc.accessToken, {
          chargeId: c.id,
          amountCents: c.amountCents,
          description,
          cardToken: input.cardToken,
          paymentMethodId: input.paymentMethodId,
          paymentType: input.paymentType,
          payerEmail: input.payerEmail,
        });
  // Cartão recusado não toca na cobrança: um Pix já gerado continua valendo (QR na página e conferido pelo worker
  // pelo id da order dele). Cartão aprovado/em análise passa a ser o pagamento acompanhado; o QR do Pix fica guardado.
  const refused = p.method === "cartao" && (p.status === "rejected" || p.status === "cancelled");
  if (!refused)
    await tx
      .update(paymentsOnline)
      .set({
        mpPaymentId: p.id,
        method: p.method,
        ...(p.method === "pix" ? { pixQr: p.pixQr ?? null, pixQrBase64: p.pixQrBase64 ?? null } : {}),
      })
      .where(eq(paymentsOnline.id, c.id));
  const applied = p.status === "approved" ? await applyProviderPayment(tx, p, acc, now) : "pending";
  return { ok: true as const, payment: p, applied };
}

export type Applied =
  | "confirmed"
  | "duplicate"
  | "mismatch"
  | "refunded"
  | "pending"
  | "ignored"
  | "late_credit"
  /** pacote vendido por link: pago, ativo e com as sessões liberadas */
  | "package_paid"
  /** pacote vendido por link: pago depois de cancelado; o valor virou crédito da cliente */
  | "package_credit"
  /** venda de produtos (0177) */
  | "sale_paid"
  | "sale_review"
  | "sale_double"
  | "sale_refunded";

/**
 * Aplica um pagamento lido na API. Aprovado: entra no extrato uma vez só (`external_id`); se cobriu o sinal pedido,
 * confirma o horário na hora e o recibo sai já (`sendDepositNoticesNow`) ou na próxima rodada do worker. Se o sinal já estava coberto
 * (marcado à mão) ou o horário foi cancelado/passou, o dinheiro vira crédito da cliente e nada se perde.
 */
export async function applyProviderPayment(
  tx: Tx,
  p: MpPayment,
  account: { mpUserId: string },
  now = new Date(),
): Promise<Applied> {
  if (!isUuid(p.externalReference)) return "ignored";
  const [c] = await tx.select().from(paymentsOnline).where(eq(paymentsOnline.id, p.externalReference));
  if (!c) return "ignored";
  const d = decideConfirmation(c, p, account);
  if (d === "ignore") return "ignored";
  if (d === "pending") return "pending";
  // Venda de produtos: antes de qualquer uso do extrato
  if (c.saleId) {
    const sc = { ...c, saleId: c.saleId };
    if (d === "mismatch") return mismatchSale(tx, sc, p);
    if (d === "refund") return refundSale(tx, sc, p.id);
    return applySalePayment(tx, sc, p, now);
  }
  if (d === "mismatch") {
    if (c.status === "open")
      await tx.update(paymentsOnline).set({ status: "mismatch" }).where(eq(paymentsOnline.id, c.id));
    return "mismatch";
  }
  const externalId = `mp:${p.id}`;
  if (d === "refund") return (await reverseProviderPayment(tx, c.id, externalId)) ? "refunded" : "duplicate";
  const appointmentId = c.appointmentId;
  const clientId = c.clientId;
  // O banco só deixa a cobrança de venda (tratada à parte) ficar sem cliente
  if (!clientId) throw new Error(`Cobrança ${c.id} (kind=${c.kind}) sem cliente`);
  if (appointmentId === null) {
    // Cobrança de pacote (0128): sem horário, só tem `client_package_id` (o banco exige um dos dois)
    if (c.kind === "package" && c.clientPackageId)
      return applyPackagePayment(tx, { ...c, clientId, clientPackageId: c.clientPackageId }, p, externalId, now);
    if (c.kind === "package_balance" && c.clientPackageId)
      return applyPackageBalancePayment(tx, { ...c, clientId, clientPackageId: c.clientPackageId }, p, externalId, now);
    throw new Error(`Cobrança ${c.id} (kind=${c.kind}) sem horário nem pacote`);
  }
  if (c.kind === "balance") return applyBalancePayment(tx, { ...c, clientId, appointmentId }, p, externalId, now);

  const [a] = await tx
    .select({ status: appointments.status, startsAt: appointments.startsAt })
    .from(appointments)
    .where(eq(appointments.id, appointmentId))
    // Trava o horário antes de ler o status e gravar o pagamento: o worker de reservas vencidas
    // (releaseExpiredHolds) trava a mesma linha, então um decide antes do outro (nunca cancela com pagamento no ar).
    // Ordem de travas: appointments -> payments_online/ledger, igual ao worker; ninguém aqui trava payments_online antes.
    .for("update");
  const wasPending = await depositPending(tx, appointmentId);
  const intoAppointment = !!a && wasPending && LIVE.has(a.status) && a.startsAt > now;
  const wrote = await recordPayment(tx, {
    tenantId: c.tenantId,
    clientId,
    appointmentId: intoAppointment ? appointmentId : null,
    amountCents: p.amountCents,
    method: p.method,
    reason: MP_REASON,
    externalId,
    occurredAt: now,
  });
  if (!wrote) return "duplicate";
  await tx
    .update(paymentsOnline)
    .set({ status: "paid", paidAt: now, mpPaymentId: p.id, method: p.method })
    .where(eq(paymentsOnline.id, c.id));
  if (!intoAppointment) return "late_credit";
  // Pagou dentro da reserva do link público: ela deixa de valer e a confirmação/recibo seguem como sempre
  await tx.update(appointments).set({ publicHoldUntil: null }).where(eq(appointments.id, appointmentId));
  await afterPaymentChange(tx, appointmentId, wasPending, true, now);
  // Pago no Mercado Pago não tem Desfazer: o horário confirma já (mesmo sem WhatsApp conectado) e o recibo pode
  // sair na hora (sendDepositNoticesNow, depois do commit)
  const [due] = await tx
    .update(appointments)
    .set({ depositNoticeAt: now })
    .where(and(eq(appointments.id, appointmentId), isNotNull(appointments.depositNoticeAt)))
    .returning({ id: appointments.id });
  if (due)
    await tx
      .update(appointments)
      .set({ status: "confirmed" })
      .where(and(eq(appointments.id, appointmentId), eq(appointments.status, "pending_confirmation")));
  return "confirmed";
}

/**
 * Restante pago pelo link: entra no extrato do atendimento (baixa o "falta") e, se zerou o saldo, marca o
 * atendimento como pago. Não mexe em confirmação nem no recibo do sinal. Horário cancelado/faltou: vira crédito.
 */
async function applyBalancePayment(
  tx: Tx,
  c: { id: string; tenantId: string; clientId: string; appointmentId: string },
  p: MpPayment,
  externalId: string,
  now: Date,
): Promise<Applied> {
  const [a] = await tx
    .select({ status: appointments.status, priceCents: appointments.priceCents, paidAt: appointments.paidAt })
    .from(appointments)
    .where(eq(appointments.id, c.appointmentId));
  let intoAppointment = !!a && a.status !== "cancelled" && a.status !== "no_show";
  // Concluído: a baixa automática ("Recebido ao concluir") dá lugar ao pagamento de verdade. Já quitado por outro
  // meio (cobrança paga em dinheiro enquanto o link estava no ar): o link vira crédito do cliente, nada se perde.
  const doneAuto = intoAppointment && a.status === "done" ? await autoDonePaidCents(tx, c.appointmentId) : 0;
  if (intoAppointment && (await appointmentPaidCents(tx, c.appointmentId)) - doneAuto >= a.priceCents)
    intoAppointment = false;
  if (intoAppointment && doneAuto > 0)
    await reverseAppointmentPayments(tx, c.appointmentId, null, { onlyAuto: true, reason: "Pago pelo link do Mercado Pago" });
  const wrote = await recordPayment(tx, {
    tenantId: c.tenantId,
    clientId: c.clientId,
    appointmentId: intoAppointment ? c.appointmentId : null,
    amountCents: p.amountCents,
    method: p.method,
    reason: BALANCE_REASON,
    externalId,
    occurredAt: now,
  });
  if (!wrote) return "duplicate";
  await tx
    .update(paymentsOnline)
    .set({ status: "paid", paidAt: now, mpPaymentId: p.id, method: p.method })
    .where(eq(paymentsOnline.id, c.id));
  if (!intoAppointment) return "late_credit";
  if (!a.paidAt && (await appointmentPaidCents(tx, c.appointmentId)) >= a.priceCents)
    await tx
      .update(appointments)
      .set({ paidAt: now, paymentMethod: p.method })
      .where(eq(appointments.id, c.appointmentId));
  return "confirmed";
}

/**
 * Pacote vendido por link pago: ativa o pacote (sessões e validade contada de hoje). Se o salão cancelou a venda
 * antes (ou o pacote sumiu), o dinheiro não se perde: entra como pagamento do pacote e vira crédito da cliente.
 */
async function applyPackagePayment(
  tx: Tx,
  c: { id: string; tenantId: string; clientId: string; clientPackageId: string },
  p: MpPayment,
  externalId: string,
  now: Date,
): Promise<Applied> {
  const paidOn = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(now);
  const outcome = await activatePaidPackage(tx, {
    clientPackageId: c.clientPackageId,
    paidCents: p.amountCents,
    method: p.method,
    paidOn,
    externalId,
  });
  // "already" = pacote já ativado: o mesmo pagamento de novo (webhook repetido) é duplicado; um pagamento NOVO na
  // mesma cobrança (Pix pago duas vezes, Pix e depois cartão) não pode sumir: vira crédito, como o do pacote cancelado.
  if (outcome === "cancelled" || outcome === "already") {
    const reason =
      outcome === "already" ? "Pacote pago duas vezes pelo Mercado Pago" : "Pacote cancelado pago pelo Mercado Pago";
    const base = { tenantId: c.tenantId, clientId: c.clientId, clientPackageId: c.clientPackageId };
    const rows = await tx
      .insert(clientLedger)
      .values({
        ...base,
        kind: "payment",
        amountCents: p.amountCents,
        method: p.method,
        reason,
        externalId,
        occurredAt: now,
      })
      .onConflictDoNothing({ target: clientLedger.externalId })
      .returning({ id: clientLedger.id });
    if (rows.length === 0) return "duplicate";
    await tx.insert(clientLedger).values({
      ...base,
      kind: "credit_in",
      amountCents: p.amountCents,
      reason,
      // Liga o crédito ao pagamento que o gerou: o estorno daquele pagamento anula só este crédito
      externalId: `${externalId}:credit`,
      occurredAt: now,
    });
  }
  await tx
    .update(paymentsOnline)
    .set({ status: "paid", paidAt: now, mpPaymentId: p.id, method: p.method })
    .where(eq(paymentsOnline.id, c.id));
  return outcome === "activated" ? "package_paid" : "package_credit";
}

/**
 * Restante do pacote pago pelo link: com restante aberto, grava o pagamento e zera `balance_cents`/`balance_link_at`.
 * Sem restante (já quitado à mão ou por outro pagamento) ou pacote cancelado, o dinheiro não se perde: entra como
 * pagamento do pacote e vira crédito da cliente. Trava a linha do pacote: duas confirmações juntas não quitam duas vezes.
 */
async function applyPackageBalancePayment(
  tx: Tx,
  c: { id: string; tenantId: string; clientId: string; clientPackageId: string },
  p: MpPayment,
  externalId: string,
  now: Date,
): Promise<Applied> {
  const [pk] = await tx
    .select({
      name: clientPackages.name,
      awaitingCents: clientPackages.awaitingCents,
      balanceCents: clientPackages.balanceCents,
      cancelledAt: clientPackages.cancelledAt,
    })
    .from(clientPackages)
    .where(eq(clientPackages.id, c.clientPackageId))
    .for("update");
  const base = { tenantId: c.tenantId, clientId: c.clientId, clientPackageId: c.clientPackageId };
  // Só quita se o pacote está ativo (sinal pago) e tem restante; senão o valor vira crédito
  const settles = !!pk && !pk.cancelledAt && pk.awaitingCents === null && pk.balanceCents !== null;
  const reason = settles
    ? `Restante do pacote ${pk.name}`
    : pk?.cancelledAt
      ? "Pacote cancelado pago pelo Mercado Pago"
      : "Restante do pacote pago duas vezes pelo Mercado Pago";
  const rows = await tx
    .insert(clientLedger)
    .values({ ...base, kind: "payment", amountCents: p.amountCents, method: p.method, reason, externalId, occurredAt: now })
    .onConflictDoNothing({ target: clientLedger.externalId })
    .returning({ id: clientLedger.id });
  if (rows.length === 0) return "duplicate";
  if (settles)
    await tx
      .update(clientPackages)
      .set({ balanceCents: null, balanceLinkAt: null })
      .where(eq(clientPackages.id, c.clientPackageId));
  else
    await tx.insert(clientLedger).values({
      ...base,
      kind: "credit_in",
      amountCents: p.amountCents,
      reason,
      externalId: `${externalId}:credit`,
      occurredAt: now,
    });
  await tx
    .update(paymentsOnline)
    .set({ status: "paid", paidAt: now, mpPaymentId: p.id, method: p.method })
    .where(eq(paymentsOnline.id, c.id));
  return settles ? "package_paid" : "package_credit";
}

/** Estorno/chargeback feito no Mercado Pago: anula o lançamento daquele pagamento (uma vez só). */
async function reverseProviderPayment(tx: Tx, chargeId: string, externalId: string): Promise<boolean> {
  const [orig] = await tx.select().from(clientLedger).where(eq(clientLedger.externalId, externalId));
  const [charge] = await tx.select({ kind: paymentsOnline.kind }).from(paymentsOnline).where(eq(paymentsOnline.id, chargeId));
  await tx.update(paymentsOnline).set({ status: "refunded" }).where(eq(paymentsOnline.id, chargeId));
  if (!orig) return false;
  const rows = await tx
    .insert(clientLedger)
    .values({
      tenantId: orig.tenantId,
      clientId: orig.clientId,
      appointmentId: orig.appointmentId,
      clientPackageId: orig.clientPackageId,
      kind: "payment",
      amountCents: -orig.amountCents,
      method: orig.method,
      reason: "Estorno no Mercado Pago",
      reversesId: orig.id,
      externalId: `${externalId}:refund`,
    })
    .onConflictDoNothing()
    .returning({ id: clientLedger.id });
  // Pacote vendido por link: as sessões ficam como estão (decisão do salão). Se ESTE pagamento tinha virado crédito
  // (pacote cancelado ou pago duas vezes), só o crédito dele sai junto; o de outro pagamento continua.
  if (rows.length > 0 && orig.clientPackageId) {
    const credits = await tx
      .select()
      .from(clientLedger)
      .where(
        and(
          eq(clientLedger.externalId, `${externalId}:credit`),
          eq(clientLedger.kind, "credit_in"),
          isNull(clientLedger.reversesId),
          sql`not exists (select 1 from client_ledger r where r.reverses_id = ${clientLedger.id})`,
        ),
      );
    if (credits.length)
      await tx.insert(clientLedger).values(
        credits.map((m) => ({
          tenantId: m.tenantId,
          clientId: m.clientId,
          clientPackageId: m.clientPackageId,
          kind: m.kind,
          amountCents: -m.amountCents,
          reason: "Estorno no Mercado Pago",
          reversesId: m.id,
        })),
      );
    // Restante que quitou a dívida e foi estornado: a dívida volta (soma ao que já houver) e o link pode ser reenviado.
    // Se o pagamento tinha virado crédito, a dívida nunca foi quitada por ele: só o crédito sai (acima).
    else if (charge?.kind === "package_balance")
      await tx
        .update(clientPackages)
        .set({ balanceCents: sql`coalesce(${clientPackages.balanceCents}, 0) + ${orig.amountCents}`, balanceLinkAt: null })
        .where(and(eq(clientPackages.id, orig.clientPackageId), isNull(clientPackages.cancelledAt)));
  }
  // Estornou o restante que fechava o atendimento: ele volta a ter "falta"
  if (rows.length > 0 && orig.appointmentId) {
    const [a] = await tx
      .select({ priceCents: appointments.priceCents, paidAt: appointments.paidAt })
      .from(appointments)
      .where(eq(appointments.id, orig.appointmentId));
    if (a?.paidAt && (await appointmentPaidCents(tx, orig.appointmentId)) < a.priceCents)
      await tx
        .update(appointments)
        .set({ paidAt: null, paymentMethod: null })
        .where(eq(appointments.id, orig.appointmentId));
  }
  return rows.length > 0;
}
