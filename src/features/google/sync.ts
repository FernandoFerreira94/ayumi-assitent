import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, services, tenants } from "@/db/schema";
import { GoogleAuthError, type CalendarEventInput, type CalendarPort } from "./calendar";
import { serviceLabel } from "@/features/appointments/core";

export type SyncResult = "synced" | "skipped" | "auth" | "failed";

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
 */
export async function syncAppointment(tx: Tx, port: CalendarPort | null, appointmentId: string): Promise<SyncResult> {
  if (!port) return "skipped";
  const a = await syncSource(tx, appointmentId);
  if (!a) return "skipped";
  const event = eventFor(a);
  try {
    if (a.status === "cancelled") {
      if (a.eventId) {
        await port.deleteEvent(a.eventId);
        await tx.update(appointments).set({ googleEventId: null }).where(eq(appointments.id, a.id));
      }
    } else if (a.eventId) {
      await port.updateEvent(a.eventId, event);
    } else {
      const id = await port.createEvent(event);
      await tx.update(appointments).set({ googleEventId: id }).where(eq(appointments.id, a.id));
    }
    return "synced";
  } catch (e) {
    console.error("google_event_failed", { appointmentId, error: e instanceof Error ? e.message : String(e) });
    return e instanceof GoogleAuthError ? "auth" : "failed";
  }
}
