import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { appointments, clients, services, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode } from "@/lib/log";
import { firstName } from "@/lib/names";
import { serviceLabel } from "@/features/appointments/core";
import { DEFAULT_REMINDER_HOURS, reminderText } from "@/features/reminders/core";
import { mapLinkUrl } from "@/features/salon/map-link";
import { paidCentsSql } from "@/features/wallet/core";
import { sessionUseSql } from "@/features/wallet/packages";
import { parseSessionUse } from "@/features/wallet/session-use";
import { whatsappState, type WhatsAppState } from "@/features/shell/status";
import { bookingPreview } from "./booking-send";
import { outgoingOf, sentAt } from "./delivery";
import type { Delivery } from "./delivery-state";
import { messagingForInstance } from "./evolution";
import { firstReminderAt, whenLabel } from "./manual-when";
import { sendDirect } from "./send";
import { recordMessage } from "./store";

/** O que a folha "Mensagens ao cliente" do cartão mostra. */
export type AppointmentMessages = {
  client: string;
  whatsapp: WhatsAppState;
  /** Cliente respondeu SAIR */
  optedOut: boolean;
  booking: {
    sentLabel: string | null;
    /** Situação no WhatsApp (tiques); null = mensagem antiga ou sem registro na conversa */
    delivery: Delivery | null;
    retryLabel: string | null;
    preview: string | null;
  };
  confirm: {
    /** Já confirmado: a mensagem vai só como lembrete, sem 1/2/3 */
    confirmed: boolean;
    sentLabel: string | null;
    delivery: Delivery | null;
    /** Quando sai sozinha; null = não sai (desligada ou em cima da hora) */
    autoLabel: string | null;
    preview: string;
  };
};

async function loadRow(tenantId: string, appointmentId: string) {
  const [t] = await getDb()
    .select({
      instance: tenants.whatsappInstance,
      name: tenants.name,
      template: tenants.reminderTemplate,
      fullName: tenants.clientNameFull,
      address: tenants.address,
      packageLine: tenants.packageLine,
      pixKey: tenants.pixKey,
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
        service: serviceLabel,
        startsAt: appointments.startsAt,
        status: appointments.status,
        priceCents: appointments.priceCents,
        depositRequestedCents: appointments.depositRequestedCents,
        paidCents: paidCentsSql,
        session: sessionUseSql(appointments.id, appointments.clientPackageId, appointments.startsAt),
        reminderSentAt: appointments.reminderSentAt,
        bookingSentAt: appointments.bookingSentAt,
        bookingRetryAt: appointments.bookingRetryAt,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(eq(appointments.id, appointmentId)),
  );
  return { t, a };
}
type Salon = NonNullable<Awaited<ReturnType<typeof loadRow>>["t"]>;
type Row = NonNullable<Awaited<ReturnType<typeof loadRow>>["a"]>;

/** 1º aviso deste horário, com o texto da Central (o mesmo do worker). Confirmado = só lembrete, sem 1/2/3. */
function confirmText(tenantId: string, t: Salon | undefined, a: Row, now: Date): string {
  const left =
    a.depositRequestedCents && a.paidCents < a.depositRequestedCents ? a.depositRequestedCents - a.paidCents : 0;
  return reminderText(
    {
      client: a.client,
      service: a.service,
      startsAt: a.startsAt,
      priceCents: a.priceCents,
      session: t?.packageLine ? parseSessionUse(a.session) : null,
      deposit: left > 0 ? { cents: left, pixKey: t?.pixKey } : null,
    },
    now,
    t && { ...t, mapUrl: mapLinkUrl(tenantId) },
    a.status === "confirmed",
  );
}

/** Horário em aberto e no futuro, de cliente com telefone: só aí a folha tem o que enviar. */
const sendable = (a: Row, now: Date) =>
  !!a.phone && a.startsAt > now && (a.status === "pending_confirmation" || a.status === "confirmed");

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
  if (!sendable(a, now)) return fail("APPOINTMENT_CLOSED");
  const delivery = (at: Date | null) => (sentAt(sent, at)?.delivery as Delivery | null | undefined) ?? null;
  const auto = firstReminderAt(a.startsAt, now, { first: t?.first ?? true, hours: t?.hours ?? DEFAULT_REMINDER_HOURS });
  return ok({
    client: firstName(a.client),
    whatsapp: t?.instance ? whatsapp : "other",
    optedOut: !!a.optedOut,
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
    },
  });
}

/**
 * Botão "Enviar agora" do pedido de confirmação: manda o 1º aviso deste horário na hora e ele passa a valer como o
 * 1º aviso (o worker não manda de novo, a resposta 1/2/3 é lida como sempre e o 2º aviso conta a partir daqui).
 * Sai mesmo com o 1º aviso desligado na Central, porque o estabelecimento pediu. Cliente com SAIR não recebe.
 */
export async function sendConfirmRequestNow(
  tenantId: string,
  appointmentId: string,
  now = new Date(),
): Promise<ActionResult> {
  const { t, a } = await loadRow(tenantId, appointmentId);
  const port = t?.instance ? messagingForInstance(t.instance) : null;
  if (!port) return fail("WHATSAPP_OFFLINE");
  if (!a) return fail("NOT_FOUND");
  if (!a.phone) return fail("NO_PHONE");
  if (a.optedOut) return fail("CLIENT_OPTED_OUT");
  if (!sendable(a, now)) return fail("APPOINTMENT_CLOSED");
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
  const text = confirmText(tenantId, t, a, now);
  const res = await sendDirect(port, a.phone, text);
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
  // Já saiu: gravar na conversa como lembrete (a resposta citando esta mensagem vale). Falha aqui não volta atrás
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
