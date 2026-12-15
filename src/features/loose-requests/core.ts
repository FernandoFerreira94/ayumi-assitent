import "server-only";
import { and, eq, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import { slotLabel } from "@/features/reminders/text";

/** Pedido de remarcar/cancelar que a cliente fez por mensagem solta (sem lembrete em aberto) e que espera a profissional. */
export type LooseRequest = {
  appointmentId: string;
  clientId: string;
  clientName: string;
  service: string;
  /** "amanhã às 10:00" */
  when: string;
  intent: "cancel" | "reschedule";
  body: string;
};

/**
 * Horários em `reschedule_requested`, futuros e sem aviso enviado, cuja última mensagem da cliente foi um pedido de
 * cancelar/remarcar. Sai da lista sozinho quando a profissional remarca (volta a pendente), cancela ou conclui.
 */
export async function listLooseRequests(tx: Tx, now: Date, professionalId?: string): Promise<LooseRequest[]> {
  const rows = await tx.execute<{
    id: string;
    client_id: string;
    client: string;
    service: string;
    starts_at: Date;
    intent: string;
    body: string;
  }>(sql`
    select a.id, a.client_id, c.name as client, s.name as service, a.starts_at, m.intent, m.body
    from appointments a
    join clients c on c.id = a.client_id
    join services s on s.id = a.service_id
    join lateral (
      select intent, body from messages
      where appointment_id = a.id and direction = 'in' and intent in ('cancel','reschedule')
      order by created_at desc limit 1) m on true
    where a.status = 'reschedule_requested'
      and a.reminder_sent_at is null
      and a.starts_at > ${now.toISOString()}
      ${professionalId ? sql`and a.professional_id = ${professionalId}` : sql``}
    order by m.intent, a.starts_at`);
  return rows.map((r) => ({
    appointmentId: r.id,
    clientId: r.client_id,
    clientName: r.client,
    service: r.service,
    when: slotLabel(new Date(r.starts_at), now),
    intent: r.intent === "cancel" ? "cancel" : "reschedule",
    body: r.body,
  }));
}

/** "Manter o horário": volta a aguardar confirmação e o aviso sai normal. Só enquanto o pedido solto está aberto. */
export async function keepLooseRequest(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx
    .update(appointments)
    .set({ status: "pending_confirmation", replyAt: null })
    .where(
      and(eq(appointments.id, id), eq(appointments.status, "reschedule_requested"), isNull(appointments.reminderSentAt)),
    )
    .returning({ id: appointments.id });
  return rows.length > 0;
}
