import "server-only";
import { and, eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clientPackages, clients, paymentAccounts, paymentsOnline, services, tenants } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { isFullRequest } from "@/features/appointments/reservation";
import { slotLabel } from "@/features/reminders/text";
import { slotLong } from "./slot-long";
import { appointmentPaidCents, owedCentsSql } from "@/features/wallet/core";
import { firstName } from "@/lib/names";
import { errCode } from "@/lib/log";
import { inviteUrl } from "@/features/calendar-feed/invite-token";
import { mapLinkUrl } from "@/features/salon/map-link";
import { rejectReason, type RejectReason } from "./reject-reason";
import { activeAccount } from "./accounts";
import { applyProviderPayment, hashLinkToken, payCharge, type Applied } from "./charges";
import type { PaymentGateway } from "./gateway";
import { notifyOwnerOutcome, sendDepositNoticesNow } from "./notify";

const TOKEN = /^[A-Za-z0-9_-]{20,64}$/;
const LIVE = new Set(["pending_confirmation", "confirmed", "reschedule_requested"]);
// E-mail simples (o Mercado Pago valida de novo); o Pix da API de Orders exige payer.email
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,24}$/;

export type PayState = "open" | "paid" | "expired" | "closed";

export type PayView = {
  state: PayState;
  /** 'balance' = link do restante (a página fala em "restante", não em "sinal", e não pede confirmar o horário) */
  kind: "deposit" | "balance" | "package" | "package_balance";
  /** Cobrança de pacote (venda por link): nome e sessões; null nos demais. A página não fala de horário. */
  pkg: { name: string; sessions: number } | null;
  salon: string;
  city: string | null;
  client: string;
  service: string;
  when: string;
  /** "Sexta, 05/12 às 14:00" (resumo e recibo da página) */
  whenLong: string;
  /** "sexta", "amanhã", "mais tarde" ou "dia 05/12": fecha o "Até …" da confirmação */
  untilLabel: string;
  amountCents: number;
  /** O que falta pagar no dia, além deste sinal */
  restCents: number;
  expiresLabel: string;
  acceptCard: boolean;
  /** Public key da conta do estabelecimento (Brick do cartão); null = só Pix */
  publicKey: string | null;
  /** E-mail já cadastrado da cliente: o Pix sai sem perguntar */
  hasEmail: boolean;
  pix: { qr: string; qrBase64: string | null } | null;
  method: "pix" | "cartao" | null;
  /** Preço total do horário (para mostrar sinal agora × resto no dia) */
  priceCents: number;
  /** O pedido cobre o total (a página diz "pagamento", não "sinal"); sempre false no link do restante */
  full: boolean;
  /** Prazo do link (ISO), para a contagem regressiva */
  expiresAt: string;
  address: string | null;
  mapUrl: string | null;
  /** Convite .ics do horário ("Salvar na minha agenda") */
  calendarUrl: string | null;
  /** Telefone do estabelecimento só com dígitos (link do WhatsApp); null = não cadastrado */
  contactPhone: string | null;
  /** Recibo, quando pago: quando e o fim do número do pagamento no Mercado Pago */
  receipt: { paidLabel: string; ref: string | null } | null;
};

/** Estabelecimento da cobrança pelo hash do token (sem login: o link é a credencial). */
async function tenantOf(linkToken: string): Promise<string | null> {
  if (!TOKEN.test(linkToken)) return null;
  const [r] = await getDb()
    .select({ tenantId: paymentsOnline.tenantId })
    .from(paymentsOnline)
    .where(eq(paymentsOnline.linkTokenHash, hashLinkToken(linkToken)));
  return r?.tenantId ?? null;
}

const expiresFmt = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(d)
    .replace(",", "")
    .replace(/\.$/, "");

/** Tudo o que a página da cliente mostra. null = link inválido ou trocado (mesma resposta para todos). */
export async function loadPayView(linkToken: string, now = new Date()): Promise<PayView | null> {
  const tenantId = await tenantOf(linkToken);
  if (!tenantId) return null;
  // Conta só para consulta: o link do sinal deixa de abrir (404)
  const [state] = await getDb()
    .select({ ro: tenants.readOnlySince, closed: tenants.closedAt })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  if (!state || state.ro || state.closed) return null;
  return withTenant(tenantId, async (tx) => {
    const [r] = await tx
      .select({
        chargeId: paymentsOnline.id,
        kind: paymentsOnline.kind,
        status: paymentsOnline.status,
        amountCents: paymentsOnline.amountCents,
        expiresAt: paymentsOnline.expiresAt,
        method: paymentsOnline.method,
        pixQr: paymentsOnline.pixQr,
        pixQrBase64: paymentsOnline.pixQrBase64,
        appointmentId: appointments.id,
        pkgName: clientPackages.name,
        pkgSessions: clientPackages.sessionsTotal,
        pkgCancelledAt: clientPackages.cancelledAt,
        pkgAwaiting: clientPackages.awaitingCents,
        pkgBalance: clientPackages.balanceCents,
        apptStatus: appointments.status,
        startsAt: appointments.startsAt,
        priceCents: appointments.priceCents,
        owedCents: owedCentsSql,
        requestedCents: appointments.depositRequestedCents,
        service: serviceLabel,
        client: clients.name,
        email: clients.email,
        salon: tenants.name,
        city: tenants.addressCity,
        address: tenants.address,
        businessPhone: tenants.businessPhone,
        paidAt: paymentsOnline.paidAt,
        mpPaymentId: paymentsOnline.mpPaymentId,
        acceptCard: tenants.acceptCard,
        depositMode: tenants.depositMode,
        publicKey: paymentAccounts.publicKey,
        accountStatus: paymentAccounts.status,
      })
      .from(paymentsOnline)
      // Cobrança de pacote (0128) não tem horário: appointments/services/client_packages entram por left join
      .leftJoin(appointments, eq(appointments.id, paymentsOnline.appointmentId))
      .leftJoin(services, eq(services.id, appointments.serviceId))
      .leftJoin(clientPackages, eq(clientPackages.id, paymentsOnline.clientPackageId))
      .innerJoin(clients, eq(clients.id, paymentsOnline.clientId))
      .innerJoin(tenants, eq(tenants.id, paymentsOnline.tenantId))
      .leftJoin(paymentAccounts, eq(paymentAccounts.tenantId, paymentsOnline.tenantId))
      .where(eq(paymentsOnline.linkTokenHash, hashLinkToken(linkToken)));
    // Cobrança de venda (0177) não tem página pública
    if (!r || r.kind === "sale") return null;
    const connected = r.depositMode === "mercadopago" && r.accountStatus === "active";
    if (r.kind === "package" || r.kind === "package_balance") {
      if (!r.pkgName || r.pkgSessions === null) return null;
      // Pacote cancelado ou já pago por outro meio: o link fecha (pago por este link continua "paid").
      // Restante: vale só com o pacote ativo e restante em aberto
      const live =
        !r.pkgCancelledAt &&
        (r.kind === "package" ? r.pkgAwaiting !== null : r.pkgAwaiting === null && r.pkgBalance !== null);
      const state: PayState =
        r.status === "paid"
          ? "paid"
          : r.status !== "open" || !live || !connected
            ? r.status === "expired"
              ? "expired"
              : "closed"
            : r.expiresAt <= now
              ? "expired"
              : "open";
      return {
        state,
        kind: r.kind,
        pkg: { name: r.pkgName, sessions: r.pkgSessions },
        salon: r.salon,
        city: r.city,
        client: firstName(r.client),
        service: r.pkgName,
        when: "",
        whenLong: "",
        untilLabel: "",
        amountCents: r.amountCents,
        restCents: 0,
        expiresLabel: expiresFmt(r.expiresAt),
        acceptCard: r.acceptCard && !!r.publicKey,
        publicKey: r.publicKey ?? null,
        hasEmail: !!r.email && EMAIL.test(r.email),
        pix: r.pixQr ? { qr: r.pixQr, qrBase64: r.pixQrBase64 } : null,
        method: r.method ?? null,
        priceCents: r.amountCents,
        full: true,
        expiresAt: r.expiresAt.toISOString(),
        address: r.address?.trim() || null,
        mapUrl: r.address?.trim() ? mapLinkUrl(tenantId) : null,
        calendarUrl: null,
        contactPhone: r.businessPhone ? r.businessPhone.replace(/\D/g, "") : null,
        receipt:
          state === "paid"
            ? {
                paidLabel: expiresFmt(r.paidAt ?? now),
                ref: r.mpPaymentId ? r.mpPaymentId.slice(-6).toUpperCase() : null,
              }
            : null,
      };
    }
    if (!r.appointmentId || !r.startsAt || !r.apptStatus || r.priceCents === null) return null;
    const paid = await appointmentPaidCents(tx, r.appointmentId);
    const state: PayState =
      r.status === "paid"
        ? "paid"
        : r.status !== "open" || !LIVE.has(r.apptStatus) || (r.kind === "deposit" && r.startsAt <= now) || !connected
          ? r.status === "expired"
            ? "expired"
            : "closed"
          : r.expiresAt <= now
            ? "expired"
            : "open";
    const restCents = Math.max(0, r.priceCents - paid - (state === "paid" ? 0 : r.amountCents));
    return {
      state,
      kind: r.kind,
      pkg: null,
      salon: r.salon,
      city: r.city,
      client: firstName(r.client),
      service: r.service,
      when: slotLabel(r.startsAt, now),
      ...slotLong(r.startsAt, now),
      amountCents: r.amountCents,
      restCents,
      expiresLabel: expiresFmt(r.expiresAt),
      acceptCard: r.acceptCard && !!r.publicKey,
      publicKey: r.publicKey ?? null,
      hasEmail: !!r.email && EMAIL.test(r.email),
      pix: r.pixQr ? { qr: r.pixQr, qrBase64: r.pixQrBase64 } : null,
      method: r.method ?? null,
      priceCents: r.priceCents,
      full: r.kind === "deposit" && isFullRequest(r.requestedCents, r.owedCents),
      expiresAt: r.expiresAt.toISOString(),
      address: r.address?.trim() || null,
      mapUrl: r.address?.trim() ? mapLinkUrl(tenantId) : null,
      calendarUrl: inviteUrl(tenantId, r.appointmentId),
      contactPhone: r.businessPhone ? r.businessPhone.replace(/\D/g, "") : null,
      receipt:
        state === "paid"
          ? {
              paidLabel: expiresFmt(r.paidAt ?? now),
              ref: r.mpPaymentId ? r.mpPaymentId.slice(-6).toUpperCase() : null,
            }
          : null,
    };
  });
}

export type PayRequest =
  | { method: "pix"; email?: string }
  | {
      method: "cartao";
      cardToken: string;
      paymentMethodId: string;
      paymentType: "credit_card" | "debit_card";
      email: string;
    };

export type PayResult =
  | { ok: true; state: PayState; pix?: { qr: string; qrBase64: string | null }; review?: true }
  | {
      ok: false;
      code: "NOT_FOUND" | "CLOSED" | "EMAIL" | "CARD_OFF" | "CARD_REJECTED" | "PROVIDER";
      reason?: RejectReason;
    };

/** Lê o corpo do POST da página sem confiar em nada além do formato. */
export function parsePayRequest(body: unknown): PayRequest | null {
  if (!body || typeof body !== "object") return null;
  const b = body as Record<string, unknown>;
  const email = typeof b.email === "string" ? b.email.trim().slice(0, 254) : undefined;
  if (b.method === "pix") return { method: "pix", ...(email ? { email } : {}) };
  if (
    b.method === "cartao" &&
    typeof b.cardToken === "string" &&
    /^[A-Za-z0-9_-]{8,128}$/.test(b.cardToken) &&
    typeof b.paymentMethodId === "string" &&
    /^[a-z_]{2,30}$/.test(b.paymentMethodId) &&
    email
  )
    return {
      method: "cartao",
      cardToken: b.cardToken,
      paymentMethodId: b.paymentMethodId,
      paymentType: b.paymentType === "debit_card" ? "debit_card" : "credit_card",
      email,
    };
  return null;
}

/**
 * Paga pela página. Valor sempre o da cobrança (servidor). Pix já gerado volta o mesmo (nunca cria outro).
 * O e-mail cadastrado da cliente vale para o Pix; sem ele, a página pede.
 */
export async function payByLink(
  linkToken: string,
  req: PayRequest,
  gw: PaymentGateway,
  now = new Date(),
): Promise<PayResult> {
  const tenantId = await tenantOf(linkToken);
  if (!tenantId) return { ok: false, code: "NOT_FOUND" };
  let confirmed = false;
  let other: { applied: Applied; chargeId: string; amountCents: number } | null = null;
  const res = await withTenant(tenantId, async (tx): Promise<PayResult> => {
    const [c] = await tx
      .select({
        id: paymentsOnline.id,
        status: paymentsOnline.status,
        expiresAt: paymentsOnline.expiresAt,
        pixQr: paymentsOnline.pixQr,
        pixQrBase64: paymentsOnline.pixQrBase64,
        email: clients.email,
      })
      .from(paymentsOnline)
      .innerJoin(clients, eq(clients.id, paymentsOnline.clientId))
      .where(eq(paymentsOnline.linkTokenHash, hashLinkToken(linkToken)));
    if (!c) return { ok: false, code: "NOT_FOUND" };
    if (c.status === "paid") return { ok: true, state: "paid" };
    if (c.status !== "open" || c.expiresAt <= now) return { ok: false, code: "CLOSED" };
    if (req.method === "pix" && c.pixQr)
      return { ok: true, state: "open", pix: { qr: c.pixQr, qrBase64: c.pixQrBase64 } };
    const email = req.email ?? c.email ?? "";
    if (!EMAIL.test(email)) return { ok: false, code: "EMAIL" };
    const r = await payCharge(
      tx,
      gw,
      c.id,
      req.method === "pix"
        ? { method: "pix", payerEmail: email }
        : {
            method: "cartao",
            cardToken: req.cardToken,
            paymentMethodId: req.paymentMethodId,
            paymentType: req.paymentType,
            payerEmail: email,
          },
      now,
    );
    if (!r.ok) return { ok: false, code: r.code === "CARD_OFF" ? "CARD_OFF" : "CLOSED" };
    confirmed = r.applied === "confirmed";
    if (r.applied !== "confirmed" && r.applied !== "pending")
      other = { applied: r.applied, chargeId: c.id, amountCents: r.payment.amountCents };
    if (req.method === "cartao")
      return r.payment.status === "approved"
        ? {
            ok: true,
            state:
              r.applied === "confirmed" ||
              r.applied === "duplicate" ||
              r.applied === "late_credit" ||
              r.applied === "package_paid" ||
              r.applied === "package_credit"
                ? "paid"
                : "open",
          }
        : r.payment.status === "pending" || r.payment.status === "in_process"
          ? { ok: true, state: "open", review: true }
          : { ok: false, code: "CARD_REJECTED", reason: rejectReason(r.payment.statusDetail) };
    return {
      ok: true,
      state: "open",
      pix: r.payment.pixQr ? { qr: r.payment.pixQr, qrBase64: r.payment.pixQrBase64 ?? null } : undefined,
    };
  });
  // Cartão aprovado na hora: recibo no WhatsApp já, depois do commit
  if (confirmed) await sendDepositNoticesNow(tenantId, now);
  else if (other) await notifyOwnerOutcome(tenantId, other, now);
  return res;
}

/** Situação para a página perguntar enquanto o Pix não cai (sem dado pessoal). */
// Última consulta ao Mercado Pago por cobrança (por instância): a página pergunta a cada 5 s, a API no máximo a cada 15 s
const lastAsk = new Map<string, number>();
const ASK_EVERY_MS = 15_000;

/**
 * Estado para a página que espera o pagamento. Com Pix ou cartão em análise já gerados, também pergunta ao
 * Mercado Pago (no máximo a cada 15 s): a tela confirma mesmo se o aviso (webhook) atrasar ou não chegar.
 * Aplicar é idempotente, então aviso e consulta ao mesmo tempo nunca lançam duas vezes.
 */
export async function payStatus(linkToken: string, gw?: PaymentGateway, now = new Date()): Promise<PayState | null> {
  return (await payStatusDetail(linkToken, gw, now))?.state ?? null;
}

export type PayStatus = { state: PayState; rejected?: RejectReason };

/**
 * Igual a `payStatus`, e avisa quando o cartão que estava em análise foi recusado (a página para de esperar e
 * mostra o motivo, em vez de ficar "em análise" para sempre).
 */
export async function payStatusDetail(
  linkToken: string,
  gw?: PaymentGateway,
  now = new Date(),
): Promise<PayStatus | null> {
  const v = await loadPayView(linkToken, now);
  if (!v || v.state !== "open" || !gw) return v ? { state: v.state } : null;
  const tenantId = await tenantOf(linkToken);
  if (!tenantId) return { state: v.state };
  const hash = hashLinkToken(linkToken);
  const last = lastAsk.get(hash) ?? 0;
  if (now.getTime() - last < ASK_EVERY_MS) return { state: v.state };
  lastAsk.set(hash, now.getTime());
  if (lastAsk.size > 5_000) lastAsk.clear();
  // Falha ao perguntar (Mercado Pago fora, token a renovar): a página segue esperando; o aviso e o worker cobrem
  const asked = await withTenant(
    tenantId,
    async (
      tx,
    ): Promise<{ applied: Applied; chargeId: string; amountCents: number } | { rejected: RejectReason } | null> => {
      const [c] = await tx
        .select({ id: paymentsOnline.id, mpPaymentId: paymentsOnline.mpPaymentId })
        .from(paymentsOnline)
        .where(eq(paymentsOnline.linkTokenHash, hash));
      if (!c?.mpPaymentId) return null;
      const acc = await activeAccount(tx, tenantId, gw, now);
      if (!acc) return null;
      const p = await gw.getPayment(acc.accessToken, c.mpPaymentId);
      if (p.status === "approved")
        return { applied: await applyProviderPayment(tx, p, acc, now), chargeId: c.id, amountCents: p.amountCents };
      if (p.method === "cartao" && (p.status === "rejected" || p.status === "cancelled")) {
        // Cartão recusado depois da análise: a cobrança volta a aceitar outro pagamento
        await tx
          .update(paymentsOnline)
          .set({ mpPaymentId: null })
          .where(and(eq(paymentsOnline.id, c.id), eq(paymentsOnline.mpPaymentId, p.id)));
        return { rejected: rejectReason(p.statusDetail) };
      }
      return null;
    },
  ).catch((e) => {
    console.error(JSON.stringify({ level: "warn", msg: "pay_status_ask_failed", ...errCode(e) }));
    return null;
  });
  if (!asked) return { state: v.state };
  if ("rejected" in asked) return { state: v.state, rejected: asked.rejected };
  if (asked.applied === "confirmed") await sendDepositNoticesNow(tenantId, now);
  else await notifyOwnerOutcome(tenantId, asked, now);
  return { state: (await loadPayView(linkToken, now))?.state ?? v.state };
}
