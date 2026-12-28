import "server-only";
import { and, desc, eq, isNotNull, isNull } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, messages } from "@/db/schema";
import { clientScope, scopeFor } from "@/features/clients/scope";
import { loadAppointmentView, type AppointmentView } from "@/features/recent-actions/store";
import { canAs, type Actor } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";

export type AvisoDetail = {
  appointment: AppointmentView | null;
  /** Quando saiu o último aviso ao cliente (1º ou 2º), ISO */
  toldAt: string | null;
  /** Última mensagem recebida sobre o horário */
  message: string | null;
  /** Horário que o cliente pediu, só quando está livre */
  asked: { date: string; time: string } | null;
  durationMin: number;
  /** Conta só para consulta: vê, não age */
  readOnly: boolean;
};

export type AvisoRef = { appointmentId: string } | { clientId: string };

type Loaded = Omit<AvisoDetail, "asked" | "readOnly">;

/** O horário de um aviso, como está agora. Por cliente, é o da última mensagem não lida que pede resposta. */
export async function loadDetail(tx: Tx, me: Actor, ref: AvisoRef, now: Date): Promise<ActionResult<Loaded>> {
  let appointmentId: string | null;
  let message: string | null = null;
  if ("appointmentId" in ref) {
    const [row] = await tx
      .select({ professionalId: appointments.professionalId })
      .from(appointments)
      .where(eq(appointments.id, ref.appointmentId));
    if (!row) return fail("NOT_FOUND");
    if (!canAs(me, "agenda.edit", row.professionalId)) return fail("FORBIDDEN");
    appointmentId = ref.appointmentId;
    const [last] = await tx
      .select({ body: messages.body })
      .from(messages)
      .where(and(eq(messages.appointmentId, appointmentId), eq(messages.direction, "in")))
      .orderBy(desc(messages.createdAt))
      .limit(1);
    message = last?.body ?? null;
  } else {
    const scope = await scopeFor(tx, me);
    const [client] = await tx
      .select({ id: clients.id })
      .from(clients)
      .where(and(eq(clients.id, ref.clientId), clientScope(scope)));
    if (!client) return fail("NOT_FOUND");
    const [last] = await tx
      .select({ body: messages.body, appointmentId: messages.appointmentId })
      .from(messages)
      .where(
        and(
          eq(messages.clientId, ref.clientId),
          eq(messages.direction, "in"),
          isNull(messages.readAt),
          isNotNull(messages.intent),
        ),
      )
      .orderBy(desc(messages.createdAt))
      .limit(1);
    message = last?.body ?? null;
    appointmentId = last?.appointmentId ?? null;
  }
  const appointment = appointmentId ? await loadAppointmentView(tx, me, appointmentId, now) : null;
  const [sent] = appointment
    ? await tx
        .select({ first: appointments.reminderSentAt, second: appointments.nudgeSentAt })
        .from(appointments)
        .where(eq(appointments.id, appointment.id))
    : [];
  const told = sent ? [sent.first, sent.second].filter((d) => d !== null).sort((a, b) => b.getTime() - a.getTime())[0] : undefined;
  return ok({
    appointment,
    toldAt: told?.toISOString() ?? null,
    message,
    durationMin: appointment?.minutes ?? 0,
  });
}
