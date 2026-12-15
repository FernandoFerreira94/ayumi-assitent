import { and, eq, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, googleEventLinks, services, tenants } from "@/db/schema";
import { GoogleAuthError, type CalendarEventInput, type CalendarPort } from "./calendar";
import { serviceLabel } from "@/features/appointments/core";

export type SyncResult = "synced" | "skipped" | "auth" | "failed";

/**
 * Trava a linha do atendimento até o fim da transação (`select ... for update`): duas sincronizações do mesmo
 * atendimento não criam dois eventos (a segunda espera e já vê o id que a primeira gravou).
 */
export async function lockAppointment(tx: Tx, appointmentId: string): Promise<void> {
  await tx.execute(sql`select id from appointments where id = ${appointmentId} for update`);
}

/** O atendimento com o que vai para o evento do Google (cliente, serviço, salão). */
export async function syncSource(tx: Tx, appointmentId: string) {
  const [a] = await tx
    .select({
      id: appointments.id,
      status: appointments.status,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      eventId: appointments.googleEventId,
      client: clients.name,
      phone: clients.phoneE164,
      instagram: clients.instagram,
      email: clients.email,
      service: serviceLabel,
      tz: tenants.timezone,
      address: tenants.address,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .innerJoin(tenants, eq(tenants.id, appointments.tenantId))
    .where(eq(appointments.id, appointmentId));
  return a ?? null;
}

export type SyncSource = NonNullable<Awaited<ReturnType<typeof syncSource>>>;

/** Evento do Google de um atendimento. */
export function eventFor(a: SyncSource): CalendarEventInput {
  return {
    summary: `${a.service} — ${a.client}`,
    // Sem telefone (cliente do Instagram): mostra o @ ou nada, nunca "WhatsApp: null"
    description: a.phone ? `WhatsApp: ${a.phone}` : a.instagram ? `Instagram: @${a.instagram}` : "",
    startsAt: a.startsAt,
    endsAt: a.endsAt,
    timeZone: a.tz,
    attendeeEmail: a.email ?? undefined,
    location: a.address?.trim() || undefined,
  };
}

/**
 * Espelha um agendamento no Google Agenda.
 * - cancelado → apaga o evento (se existir)
 * - sem evento → cria e guarda o id
 * - com evento → atualiza
 * Nunca lança: falha vira resultado, para não travar a agenda.
 * `accountUserId` (login dono da conta Google): o evento fica registrado em `google_event_links`, para o salão que
 * virar equipe saber em que conta cada evento está (só banco; nada muda no Google).
 */
export async function syncAppointment(
  tx: Tx,
  port: CalendarPort | null,
  appointmentId: string,
  accountUserId?: string,
): Promise<SyncResult> {
  if (!port) return "skipped";
  await lockAppointment(tx, appointmentId);
  const a = await syncSource(tx, appointmentId);
  if (!a) return "skipped";
  const event = eventFor(a);
  const link = async (eventId: string) => {
    if (!accountUserId) return;
    await tx
      .insert(googleEventLinks)
      .values({ appointmentId: a.id, accountUserId, eventId })
      .onConflictDoUpdate({
        target: [googleEventLinks.appointmentId, googleEventLinks.accountUserId],
        set: { eventId },
      });
  };
  try {
    if (a.status === "cancelled") {
      if (a.eventId) {
        await port.deleteEvent(a.eventId);
        await tx.update(appointments).set({ googleEventId: null }).where(eq(appointments.id, a.id));
        if (accountUserId)
          await tx
            .delete(googleEventLinks)
            .where(and(eq(googleEventLinks.appointmentId, a.id), eq(googleEventLinks.accountUserId, accountUserId)));
      }
    } else if (a.eventId) {
      await port.updateEvent(a.eventId, event);
      await link(a.eventId);
    } else {
      const id = await port.createEvent(event);
      await tx.update(appointments).set({ googleEventId: id }).where(eq(appointments.id, a.id));
      await link(id);
    }
    return "synced";
  } catch (e) {
    console.error("google_event_failed", { appointmentId, error: e instanceof Error ? e.message : String(e) });
    return e instanceof GoogleAuthError ? "auth" : "failed";
  }
}
