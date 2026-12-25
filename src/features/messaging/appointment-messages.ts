import "server-only";
import { receiverOf } from "@/features/payments/receiver";
import { and, eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, services, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { formatTime, todayStr } from "@/lib/dates";
import { errCode } from "@/lib/log";
import { firstName } from "@/lib/names";
import { phoneLabel } from "@/lib/phone";
import { serviceLabel } from "@/features/appointments/core";
import { isFullRequest } from "@/features/appointments/reservation";
import { DEFAULT_REMINDER_HOURS, reminderText } from "@/features/reminders/core";
import { sendDepositDue } from "@/features/reminders/deposit-due";
import { depositDueText, noticeVars, type MessageData } from "@/features/reminders/text";
import { mpEnabled } from "@/features/payments/accounts";
import { depositOffer } from "@/features/payments/deposit-request";
import { hasPixKey } from "@/features/payments/payout";
import { mapLinkUrl } from "@/features/salon/map-link";
import { owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { packageBalanceText } from "@/features/wallet/package-text";
import { sessionUseSql } from "@/features/wallet/packages";
import { parseSessionUse } from "@/features/wallet/session-use";
import { whatsappState, type WhatsAppState } from "@/features/shell/status";
import { bookingPreview } from "./booking-send";
import { outgoingOf, sentAt } from "./delivery";
import type { Delivery } from "./delivery-state";
import { loadWaTenant, messagingForTenant, waConnectedSql } from "./provider";
import { firstReminderAt, whenLabel } from "./manual-when";
import { buildNotice } from "./notice";
import { sendNoticeDirect } from "./send";
import { recordMessage } from "./store";

/** O que a folha "Mensagens ao cliente" do cartão mostra. */
export type AppointmentMessages = {
  client: string;
  whatsapp: WhatsAppState;
  /** Cliente respondeu SAIR */
  optedOut: boolean;
  /** Quem recebe este atendimento tem chave Pix (linha embaixo de "Pedir sinal" e "Cobrar sinal") */
  pixKey: boolean;
  /**
   * "Pedir sinal": horário pendente, futuro, sem sinal pedido e sem nada pago. Valor sugerido = % de Ajustes ›
   * Pagamentos sobre o que a cliente deve. `canSend` = há como cobrar (chave Pix ou Mercado Pago). null = não oferece.
   */
  request: { suggestedCents: number; maxCents: number; canSend: boolean } | null;
  booking: {
    sentLabel: string | null;
    /** Situação no WhatsApp (tiques); null = mensagem antiga ou sem registro na conversa */
    delivery: Delivery | null;
    retryLabel: string | null;
    preview: string | null;
  };
  confirm: {
    /** Já confirmado: a mensagem vai só como lembrete, sem pedir confirmação */
    confirmed: boolean;
    sentLabel: string | null;
    delivery: Delivery | null;
    /** Quando sai sozinha; null = não sai (desligada ou em cima da hora) */
    autoLabel: string | null;
    preview: string;
    /**
     * Sinal pedido e não pago num horário não confirmado: o botão vira "Cobrar sinal" e a mensagem é o aviso de
     * sinal pendente (link novo do Mercado Pago ou a chave Pix), sem pedir confirmação. null = pedido de confirmação normal.
     */
    deposit: { cents: number; online: boolean } | null;
  };
  /** Horário de pacote: texto do saldo pronto para a dona revisar e enviar na conversa (nada sai sozinho) */
  balance: { clientId: string; phone: string; text: string } | null;
};

async function loadRow(tenantId: string, appointmentId: string) {
  const [t] = await getDb()
    .select({
      connected: sql<boolean>`${waConnectedSql}`,
      name: tenants.name,
      template: tenants.reminderTemplate,
      fullName: tenants.clientNameFull,
      address: tenants.address,
      packageLine: tenants.packageLine,
      pixKey: tenants.pixKey,
      depositMode: tenants.depositMode,
      depositPct: tenants.depositPct,
      depositTemplate: tenants.depositDueTemplate,
      first: tenants.firstReminder,
      hours: tenants.reminderHours,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const [a] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        clientId: clients.id,
        client: clients.name,
        phone: clients.phoneE164,
        optedOut: clients.optedOutAt,
        professionalId: appointments.professionalId,
        service: serviceLabel,
        startsAt: appointments.startsAt,
        status: appointments.status,
        priceCents: appointments.priceCents,
        depositRequestedCents: appointments.depositRequestedCents,
        paidCents: paidCentsSql,
        owedCents: owedCentsSql,
        session: sessionUseSql(appointments.id, appointments.clientPackageId, appointments.startsAt),
        packageExpiresOn: sql<string | null>`(select cp.expires_on::text from client_packages cp where cp.id = ${appointments.clientPackageId})`,
        reminderSentAt: appointments.reminderSentAt,
        bookingSentAt: appointments.bookingSentAt,
        bookingRetryAt: appointments.bookingRetryAt,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(eq(appointments.id, appointmentId)),
  );
  // Prévias e envios usam a chave de quem recebe este atendimento
  const r = a ? await withTenant(tenantId, (tx) => receiverOf(tx, a.professionalId)) : null;
  return { t: t && r ? { ...t, pixKey: r.pixKey, depositMode: r.mode } : t, a };
}
type Salon = NonNullable<Awaited<ReturnType<typeof loadRow>>["t"]>;
type Row = NonNullable<Awaited<ReturnType<typeof loadRow>>["a"]>;

/** Link na prévia da folha: o de verdade só nasce no envio (cada link novo invalida o anterior). */
const PREVIEW_PAY_URL = "(link do pagamento)";

const onlineDeposit = (t: Salon | undefined) => t?.depositMode === "mercadopago" && mpEnabled();

function messageData(t: Salon | undefined, a: Row): MessageData {
  const left =
    a.depositRequestedCents && a.paidCents < a.depositRequestedCents ? a.depositRequestedCents - a.paidCents : 0;
  return {
    client: a.client,
    service: a.service,
    startsAt: a.startsAt,
    priceCents: a.priceCents,
    session: t?.packageLine ? parseSessionUse(a.session) : null,
    // Confirmado + sinal pedido depois: "Cobrar sinal" com texto próprio (sem "reservado" nem "liberar o horário")
    confirmed: a.status === "confirmed",
    deposit:
      left > 0 ? { cents: left, pixKey: t?.pixKey, full: isFullRequest(a.depositRequestedCents, a.owedCents) } : null,
  };
}

const depositDueOf = (t: Salon | undefined, a: Row) => {
  const data = messageData(t, a);
  return data.deposit?.cents ?? 0;
};

/**
 * 1º aviso deste horário, com o texto da Central (o mesmo do worker). Confirmado = só lembrete, sem pedir confirmação. Sinal
 * pendente = aviso de sinal pendente (na prévia, o link aparece como "(link do pagamento)").
 */
function confirmText(tenantId: string, t: Salon | undefined, a: Row, now: Date): string {
  const data = messageData(t, a);
  const opts = t && { ...t, mapUrl: mapLinkUrl(tenantId) };
  if (data.deposit?.cents)
    return depositDueText(
      {
        ...data,
        deposit: onlineDeposit(t)
          ? { cents: data.deposit!.cents, payUrl: PREVIEW_PAY_URL, full: data.deposit!.full }
          : data.deposit,
      },
      now,
      { ...opts, template: t?.depositTemplate },
    );
  return reminderText(data, now, opts, a.status === "confirmed");
}

/** Envio recusado dentro do savepoint do link novo: desfaz a troca do token. */
class NotSent extends Error {
  constructor(readonly result: ActionResult<never>) {
    super("deposit_due_not_sent");
  }
}

/**
 * Horário em aberto, de cliente com telefone: só aí a folha tem o que enviar. Vale também para horário que já passou:
 * o envio manual é pedido da dona (só o automático fica em silêncio, e isso é checado nos workers).
 */
const sendable = (a: Row) =>
  !!a.phone && (a.status === "pending_confirmation" || a.status === "confirmed");

/** "Saldo do pacote": só quando o horário usa uma sessão de pacote. */
function balanceOf(a: Row, now: Date): AppointmentMessages["balance"] {
  const use = parseSessionUse(a.session);
  if (!use) return null;
  const next = a.startsAt > now ? a.startsAt : null;
  return {
    clientId: a.clientId,
    phone: phoneLabel(a.phone),
    text: packageBalanceText({
      firstName: firstName(a.client),
      packageName: use.name,
      used: use.total - use.left,
      total: use.total,
      expiresOn: a.packageExpiresOn,
      next: next && { date: todayStr(next), time: formatTime(next) },
    }),
  };
}

export async function loadAppointmentMessages(
  tenantId: string,
  appointmentId: string,
  now = new Date(),
): Promise<ActionResult<AppointmentMessages>> {
  const [{ t, a }, whatsapp, sent] = await Promise.all([
    loadRow(tenantId, appointmentId),
    whatsappState(tenantId),
    withTenant(tenantId, (tx) => outgoingOf(tx, appointmentId)),
  ]);
  if (!a) return fail("NOT_FOUND");
  if (!sendable(a)) return fail("APPOINTMENT_CLOSED");
  const delivery = (at: Date | null) => (sentAt(sent, at)?.delivery as Delivery | null | undefined) ?? null;
  const auto = firstReminderAt(a.startsAt, now, { first: t?.first ?? true, hours: t?.hours ?? DEFAULT_REMINDER_HOURS });
  return ok({
    client: firstName(a.client),
    whatsapp: t?.connected ? whatsapp : "other",
    optedOut: !!a.optedOut,
    pixKey: hasPixKey(t),
    request: (() => {
      const offer = depositOffer(
        {
          status: a.status,
          startsAt: a.startsAt,
          requestedCents: a.depositRequestedCents,
          paidCents: a.paidCents,
          owedCents: a.owedCents,
        },
        t?.depositPct ?? 30,
        now,
      );
      return offer && { ...offer, canSend: hasPixKey(t) || onlineDeposit(t) };
    })(),
    booking: {
      sentLabel: a.bookingSentAt ? whenLabel(a.bookingSentAt, now) : null,
      delivery: delivery(a.bookingSentAt),
      retryLabel: !a.bookingSentAt && a.bookingRetryAt ? whenLabel(a.bookingRetryAt, now) : null,
      preview: await bookingPreview(tenantId, appointmentId, now),
    },
    confirm: {
      confirmed: a.status === "confirmed",
      sentLabel: a.reminderSentAt ? whenLabel(a.reminderSentAt, now) : null,
      delivery: delivery(a.reminderSentAt),
      autoLabel: !a.reminderSentAt && auto ? whenLabel(auto, now) : null,
      preview: confirmText(tenantId, t, a, now),
      deposit: depositDueOf(t, a) ? { cents: depositDueOf(t, a), online: onlineDeposit(t) } : null,
    },
    balance: balanceOf(a, now),
  });
}

/**
 * Botão "Enviar agora" do pedido de confirmação: manda o 1º aviso deste horário na hora e ele passa a valer como o
 * 1º aviso (o worker não manda de novo, a resposta é lida como sempre e o 2º aviso conta a partir daqui).
 * Sai mesmo com o 1º aviso desligado na Central, porque o estabelecimento pediu. Cliente com SAIR não recebe.
 */
export async function sendConfirmRequestNow(
  tenantId: string,
  appointmentId: string,
  now = new Date(),
): Promise<ActionResult> {
  const { t, a } = await loadRow(tenantId, appointmentId);
  const wa = await loadWaTenant(getDb(), tenantId);
  const port = wa ? await messagingForTenant(wa) : null;
  if (!port) return fail("WHATSAPP_OFFLINE");
  if (!a) return fail("NOT_FOUND");
  if (!a.phone) return fail("NO_PHONE");
  if (a.optedOut) return fail("CLIENT_OPTED_OUT");
  if (!sendable(a)) return fail("APPOINTMENT_CLOSED");
  const prev = a.reminderSentAt;
  // Reserva antes de enviar (como o claimDue do worker): se a rodada pegou o mesmo horário agora, só um manda
  const claimed = await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ reminderSentAt: now })
      .where(
        and(
          eq(appointments.id, appointmentId),
          prev ? eq(appointments.reminderSentAt, prev) : sql`${appointments.reminderSentAt} is null`,
        ),
      )
      .returning({ id: appointments.id }),
  );
  if (!claimed.length) return fail("MESSAGE_JUST_SENT");
  const phone = a.phone;
  // Sinal pendente ("Cobrar sinal"): aviso do sinal com link novo do Mercado Pago (ou Pix), no lugar do 1º aviso
  const data = messageData(t, a);
  const depositDue = !!data.deposit?.cents;
  const sentOut: { text: string; res: ActionResult<{ id: string | null }> } = depositDue
    ? await withTenant(tenantId, (tx) =>
        sendDepositDue(
          tx,
          appointmentId,
          { ...data, deposit: data.deposit! },
          { ...t, mapUrl: mapLinkUrl(tenantId), template: t?.depositTemplate },
          now,
          async (_txt, notice) => {
            const r = await sendNoticeDirect(port, phone, notice);
            if (!r.ok) throw new NotSent(r);
            return r.data;
          },
        ),
      ).then(
        (o) => ({ text: o.text, res: ok({ id: o.id }) }),
        (e) => {
          if (e instanceof NotSent) return { text: "", res: e.result };
          // Falha antes do envio (banco): devolve o horário para o worker, como uma falha do WhatsApp
          console.error(JSON.stringify({ level: "warn", msg: "deposit_due_failed", ...errCode(e) }));
          return { text: "", res: fail("UNKNOWN") as ActionResult<never> };
        },
      )
    : await (async () => {
        const text = confirmText(tenantId, t, a, now);
        const notice = buildNotice("lembrete", text, noticeVars(messageData(t, a), now, t, "word"));
        return { text, res: await sendNoticeDirect(port, phone, notice) };
      })();
  const { text, res } = sentOut;
  if (!res.ok) {
    console.error(JSON.stringify({ level: "warn", msg: "confirm_request_failed", code: res.code }));
    // Não saiu: devolve o estado anterior (o worker manda no horário dele, se ainda couber)
    await withTenant(tenantId, (tx) =>
      tx
        .update(appointments)
        .set({ reminderSentAt: prev })
        .where(and(eq(appointments.id, appointmentId), eq(appointments.reminderSentAt, now))),
    ).catch((e) =>
      console.error(JSON.stringify({ level: "warn", msg: "confirm_request_release_failed", ...errCode(e) })),
    );
    return res;
  }
  // Já saiu: gravar na conversa como lembrete (a resposta citando esta mensagem vale). Falha aqui não volta atrás.
  // "Cobrar sinal" já mandou o link: o envio agendado deixa de valer (senão o worker mandaria outro no dia marcado)
  if (depositDue)
    await withTenant(tenantId, (tx) =>
      tx.update(appointments).set({ depositLinkAt: null }).where(eq(appointments.id, appointmentId)),
    ).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "deposit_link_clear_failed", ...errCode(e) })));
  await withTenant(tenantId, (tx) =>
    recordMessage(tx, tenantId, {
      clientId: a.clientId,
      appointmentId,
      direction: "out",
      kind: "reminder",
      body: text,
      externalId: res.data.id,
      createdAt: now,
    }),
  ).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "confirm_request_record_failed", ...errCode(e) })));
  return ok();
}
