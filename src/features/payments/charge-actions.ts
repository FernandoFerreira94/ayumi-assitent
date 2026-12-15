"use server";

import { receiverForAppointment } from "./receiver";
import { isUuid } from "@/lib/uuid";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, paymentsOnline, services, tenants } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { isReserved } from "@/features/appointments/reservation";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { lastPayLink, outgoingOf } from "@/features/messaging/delivery";
import type { Delivery } from "@/features/messaging/delivery-state";
import { buildNotice } from "@/features/messaging/notice";
import { sendNoticeDirect } from "@/features/messaging/send";
import { recordMessage } from "@/features/messaging/store";
import { slotLabel } from "@/features/reminders/text";
import { formatBRL, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode } from "@/lib/log";
import { firstName } from "@/lib/names";
import { requireTenant } from "@/lib/tenant";
import { mayActOnAppointment } from "@/features/team/appointment-access";
import { writableOrReadOnly } from "@/lib/writable";
import { mpEnabled } from "./accounts";
import { appointmentPaidCents, autoDonePaidCents, paidCentsSql } from "@/features/wallet/core";
import type { ChargeKind } from "@/db/schema";
import { balanceDue, openBalanceCharge, openCharge } from "./charges";
import { balanceLinkText } from "./balance-text";
import { paymentAccounts } from "@/db/schema";
import { payLinkUrl } from "./urls";
import { parseLinkSchedule } from "./link-schedule";
import { sendDepositLinkNow } from "./scheduled-link";

/** Envio recusado dentro da transação do link novo: desfaz a troca do token. */
class NotSent extends Error {
  constructor(readonly result: ActionResult<never>) {
    super("deposit_link_not_sent");
  }
}

export type OnlineCharge = {
  kind: ChargeKind;
  state: "open" | "paid" | "expired" | "closed";
  method: "pix" | "cartao" | null;
  amountCents: number;
  /** Último link enviado no WhatsApp; null = a cobrança abriu, mas nenhum link chegou a sair */
  link: { at: string; delivery: Delivery | null } | null;
  paidLabel: string | null;
  expiresLabel: string;
};

const fmt = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  })
    .format(d)
    .replace(",", "");

/** Situação do sinal pelo Mercado Pago de um horário (card da agenda). null = não há cobrança online. */
export async function onlineChargeAction(appointmentId: unknown): Promise<OnlineCharge | null> {
  if (typeof appointmentId !== "string" || !/^[0-9a-f-]{36}$/i.test(appointmentId) || !mpEnabled()) return null;
  const writable = await writableOrReadOnly();
  if (!writable.ok) return null; // só consulta: sem cobrança nova
  if (!(await mayActOnAppointment(writable, appointmentId))) return null;
  const { tenantId } = writable;
  const now = new Date();
  const [[c], sent] = await withTenant(tenantId, async (tx) => [
    await tx
      .select({
        kind: paymentsOnline.kind,
        status: paymentsOnline.status,
        method: paymentsOnline.method,
        amountCents: paymentsOnline.amountCents,
        createdAt: paymentsOnline.createdAt,
        paidAt: paymentsOnline.paidAt,
        expiresAt: paymentsOnline.expiresAt,
      })
      .from(paymentsOnline)
      .where(eq(paymentsOnline.appointmentId, appointmentId))
      .orderBy(desc(paymentsOnline.createdAt))
      .limit(1),
    await outgoingOf(tx, appointmentId),
  ] as const);
  if (!c) return null;
  // Pix próprio: o quadro do Mercado Pago não vale mais (só o que já foi pago continua no histórico do horário)
  const receiver = await withTenant(tenantId, (tx) => receiverForAppointment(tx, appointmentId));
  if (receiver?.mode !== "mercadopago" && c.status !== "paid") return null;
  const link = lastPayLink(sent);
  const state =
    c.status === "paid"
      ? "paid"
      : c.status === "expired" || (c.status === "open" && c.expiresAt <= now)
        ? "expired"
        : c.status === "open"
          ? "open"
          : "closed";
  return {
    kind: c.kind,
    state,
    method: c.method ?? null,
    amountCents: c.amountCents,
    link: link ? { at: fmt(link.createdAt), delivery: (link.delivery as Delivery | null) ?? null } : null,
    paidLabel: c.paidAt ? fmt(c.paidAt) : null,
    expiresLabel: fmt(c.expiresAt),
  };
}

const UUID = /^[0-9a-f-]{36}$/i;

/** Resultado de sendDepositLinkNow como ação: erro vira o código do catálogo; "pulado" também (não saiu nada). */
async function sendDepositNow(appointmentId: unknown): Promise<ActionResult<{ expiresLabel: string }>> {
  if (typeof appointmentId !== "string" || !UUID.test(appointmentId)) return fail("VALIDATION");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const o = await sendDepositLinkNow(tenantId, appointmentId);
  if (o.r !== "sent") return fail(o.code ?? "UNKNOWN");
  return ok({ expiresLabel: o.expiresAt ? fmt(o.expiresAt) : "" });
}

/**
 * Manda um link novo do sinal pelo WhatsApp do estabelecimento (o anterior deixa de abrir) com prazo novo. Passa pela
 * mesma trava do worker (sendDepositLinkNow): se o link agendado saiu agora, este reenvio volta MESSAGE_JUST_SENT em
 * vez de mandar duas vezes. Limpa o agendamento. Só vale com o sinal ainda pendente num horário futuro.
 */
export async function resendDepositLinkAction(appointmentId: unknown): Promise<ActionResult<{ expiresLabel: string }>> {
  if (typeof appointmentId !== "string" || !UUID.test(appointmentId)) return fail("VALIDATION");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!(await mayActOnAppointment(writable, appointmentId))) return fail("FORBIDDEN");
  const { tenantId } = writable;
  // "Mandar novo link" é do quadro do Mercado Pago: no Pix próprio o caminho é "Cobrar sinal" em Mensagens
  const receiver = await withTenant(tenantId, (tx) => receiverForAppointment(tx, appointmentId));
  if (receiver?.mode !== "mercadopago") return fail("PAY_LINK_OFF");
  const r = await sendDepositNow(appointmentId);
  return !r.ok && r.code === "APPOINTMENT_CLOSED" ? fail("PAY_LINK_CLOSED") : r;
}

/** "Mandar agora" do cartão: manda o link do sinal já, sem esperar o dia agendado (e limpa o agendamento). */
export async function sendDepositLinkNowAction(appointmentId: unknown): Promise<ActionResult<{ expiresLabel: string }>> {
  if (typeof appointmentId !== "string" || !UUID.test(appointmentId)) return fail("VALIDATION");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!(await mayActOnAppointment(writable, appointmentId))) return fail("FORBIDDEN");
  return sendDepositNow(appointmentId);
}

/** Link do sinal ainda agendado (não saiu) de um horário; null = nada agendado. Alimenta a linha do cartão. */
export async function scheduledLinkAction(appointmentId: unknown): Promise<{ linkAt: string } | null> {
  if (typeof appointmentId !== "string" || !UUID.test(appointmentId)) return null;
  const me = await requireTenant();
  if (!(await mayActOnAppointment(me, appointmentId))) return null;
  const { tenantId } = me;
  const [a] = await withTenant(tenantId, (tx) =>
    tx
      .select({ linkAt: appointments.depositLinkAt })
      .from(appointments)
      .where(and(eq(appointments.id, appointmentId), isNotNull(appointments.depositLinkAt))),
  );
  return a?.linkAt ? { linkAt: a.linkAt.toISOString() } : null;
}

/**
 * "Mudar dia" do cartão: troca o dia/hora em que o link sai. Mesma validação do agendar (futuro, ao menos 15 min,
 * até a véspera do horário, fora do silêncio da noite). Só enquanto o link está agendado: se saiu agora, recusa.
 */
export async function setDepositLinkAtAction(
  appointmentId: unknown,
  date: unknown,
  time: unknown,
): Promise<ActionResult<{ linkAt: string }>> {
  if (typeof appointmentId !== "string" || !UUID.test(appointmentId)) return fail("VALIDATION");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!(await mayActOnAppointment(writable, appointmentId))) return fail("FORBIDDEN");
  const { tenantId } = writable;
  const now = new Date();
  try {
    return await withTenant(tenantId, async (tx) => {
      const [a] = await tx
        .select({
          startsAt: appointments.startsAt,
          status: appointments.status,
          requested: appointments.depositRequestedCents,
          paid: paidCentsSql,
          linkAt: appointments.depositLinkAt,
        })
        .from(appointments)
        .where(eq(appointments.id, appointmentId));
      if (!a) return fail("NOT_FOUND");
      if (!a.linkAt) return fail("MESSAGE_JUST_SENT");
      if (!isReserved({ status: a.status, startsAt: a.startsAt, depositRequestedCents: a.requested, paidCents: a.paid }, now))
        return fail("APPOINTMENT_CLOSED");
      const at = parseLinkSchedule(date, time, todayStr(a.startsAt), now);
      if (at === null || at === "invalid") return fail("VALIDATION", "depositLinkDate");
      // O worker pode ter tomado o link entre a leitura e aqui: só grava enquanto continua agendado
      const rows = await tx
        .update(appointments)
        .set({ depositLinkAt: at })
        .where(and(eq(appointments.id, appointmentId), isNotNull(appointments.depositLinkAt)))
        .returning({ id: appointments.id });
      return rows.length ? ok({ linkAt: at.toISOString() }) : fail("MESSAGE_JUST_SENT");
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Manda ao cliente o link para pagar só o RESTANTE do atendimento (Pix ou cartão, mesma página do sinal). Só com
 * Mercado Pago ativo, sinal já coberto e saldo maior que zero; reenviar troca o link (o anterior para de abrir).
 */
export async function sendBalanceLinkAction(appointmentId: unknown): Promise<ActionResult<{ expiresLabel: string }>> {
  return sendPayLink(appointmentId, "balance");
}

async function sendPayLink(appointmentId: unknown, kind: ChargeKind): Promise<ActionResult<{ expiresLabel: string }>> {
  if (!isUuid(appointmentId)) return fail("VALIDATION");
  if (!mpEnabled()) return fail("NOT_ALLOWED");
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!(await mayActOnAppointment(writable, appointmentId))) return fail("FORBIDDEN");
  const { tenantId } = writable;
  const now = new Date();
  try {
    const receiver = await withTenant(tenantId, (tx) => receiverForAppointment(tx, appointmentId));
    if (receiver?.mode !== "mercadopago") return fail("PAY_LINK_OFF");
    const wa = await loadWaTenant(getDb(), tenantId);
    const port = wa ? await messagingForTenant(wa) : null;
    if (!port) return fail("WHATSAPP_OFFLINE");
    const [a] = await withTenant(tenantId, (tx) =>
      tx
        .select({
          clientId: clients.id,
          client: clients.name,
          phone: clients.phoneE164,
          optedOut: clients.optedOutAt,
          service: serviceLabel,
          startsAt: appointments.startsAt,
          priceCents: appointments.priceCents,
        })
        .from(appointments)
        .innerJoin(clients, eq(clients.id, appointments.clientId))
        .innerJoin(services, eq(services.id, appointments.serviceId))
        .where(eq(appointments.id, appointmentId)),
    );
    if (!a) return fail("NOT_FOUND");
    if (!a.phone) return fail("NO_PHONE");
    if (a.optedOut) return fail("NOT_ALLOWED");
    // Link novo e envio na mesma transação: se o WhatsApp falhar, o token não troca e o link que a cliente já tem
    // continua abrindo (trocar antes de enviar matava o link antigo sem mandar o novo)
    const out = await withTenant(tenantId, async (tx) => {
      const charge =
        kind === "balance" ? await openBalanceCharge(tx, appointmentId, now) : await openCharge(tx, appointmentId, now);
      if (!charge) return null;
      const text =
        kind === "balance"
          ? balanceLinkText({
              service: a.service,
              paidCents: (await appointmentPaidCents(tx, appointmentId)) - (await autoDonePaidCents(tx, appointmentId)),
              restCents: charge.amountCents,
              url: payLinkUrl(charge.linkToken),
            })
          : [
              `Oi, ${firstName(a.client)}! Segue o link para pagar o sinal de ${formatBRL(charge.amountCents)} do seu horário de ${a.service} ${slotLabel(a.startsAt, now)}:`,
              payLinkUrl(charge.linkToken),
              "O horário confirma sozinho quando o pagamento cair.",
            ].join("\n");
      const notice = buildNotice("cobranca", text, {
        nome: firstName(a.client),
        valor: formatBRL(charge.amountCents),
        link: payLinkUrl(charge.linkToken),
      });
      const res = await sendNoticeDirect(port, a.phone!, notice);
      if (!res.ok) throw new NotSent(res);
      return { charge, text, externalId: res.data.id };
    }).catch((e) => {
      if (e instanceof NotSent) return e.result;
      throw e;
    });
    if (!out) return fail("PAY_LINK_CLOSED");
    if ("ok" in out) return out;
    const { charge, text } = out;
    await withTenant(tenantId, (tx) =>
      recordMessage(tx, tenantId, {
        clientId: a.clientId,
        appointmentId,
        direction: "out",
        kind: "auto_reply",
        body: text,
        externalId: out.externalId,
      }),
    ).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "deposit_link_record_failed", ...errCode(e) })));
    return ok({ expiresLabel: fmt(charge.expiresAt) });
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "pay_link_resend_failed", ...errCode(e) }));
    return fail("UNKNOWN");
  }
}

/**
 * O botão "Enviar link do restante" do card: devolve quanto falta quando dá para cobrar o restante pelo Mercado
 * Pago (modo ligado, conta ativa, sinal coberto, horário aberto, saldo > 0); senão null e o botão não aparece.
 */
export async function balanceOfferAction(appointmentId: unknown): Promise<{ amountCents: number } | null> {
  if (typeof appointmentId !== "string" || !/^[0-9a-f-]{36}$/i.test(appointmentId) || !mpEnabled()) return null;
  const me = await requireTenant();
  if (!(await mayActOnAppointment(me, appointmentId))) return null;
  const { tenantId } = me;
  return withTenant(tenantId, async (tx) => {
    const amountCents = await balanceDue(tx, appointmentId);
    if (amountCents <= 0) return null;
    const [acc] = await tx
      .select({ status: paymentAccounts.status })
      .from(paymentAccounts)
      .where(eq(paymentAccounts.tenantId, tenantId));
    return acc?.status === "active" ? { amountCents } : null;
  });
}
