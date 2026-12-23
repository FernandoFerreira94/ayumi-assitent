import "server-only";
import { and, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import type { DatePref } from "@/features/messaging/date-pref";
import { slotLabel } from "@/features/reminders/text";
import { linkRequestBody } from "./text";

/** Pedido de remarcar/cancelar que a cliente fez por mensagem solta (sem lembrete em aberto) ou pelo link, e que espera a profissional. */
export type LooseRequest = {
  appointmentId: string;
  clientId: string;
  clientName: string;
  service: string;
  /** "amanhã às 10:00" */
  when: string;
  intent: "cancel" | "reschedule";
  body: string;
  /** O lembrete de confirmação deste horário já saiu (só acontece em pedido do link) */
  reminded: boolean;
};

/**
 * Horários futuros em `reschedule_requested` com pedido do link (vale mesmo com aviso enviado e acima de mensagem
 * antiga) ou, sem aviso enviado, cuja última mensagem da cliente foi um pedido de cancelar/remarcar. Sai da lista
 * sozinho quando a profissional remarca (volta a pendente), cancela ou conclui.
 */
export async function listLooseRequests(tx: Tx, now: Date, professionalId?: string): Promise<LooseRequest[]> {
  const rows = await tx.execute<{
    id: string;
    client_id: string;
    client: string;
    service: string;
    starts_at: Date;
    intent: "cancel" | "reschedule";
    body: string | null;
    link_request_at: Date | null;
    pref_date: string | null;
    pref_time: string | null;
    pref_period: DatePref["period"];
    reminded: boolean;
  }>(sql`
    select a.id, a.client_id, c.name as client, s.name as service, a.starts_at, m.body, a.link_request_at,
      a.reschedule_pref_date::text as pref_date, a.reschedule_pref_time as pref_time,
      a.reschedule_pref_period as pref_period, a.reminder_sent_at is not null as reminded,
      case
        when a.link_request_at is null then m.intent
        when a.cancel_asked_at is not null then 'cancel'
        else 'reschedule'
      end as intent
    from appointments a
    join clients c on c.id = a.client_id
    join services s on s.id = a.service_id
    left join lateral (
      select intent, body from messages
      where appointment_id = a.id and direction = 'in' and intent in ('cancel','reschedule')
      order by created_at desc limit 1) m on true
    where a.status = 'reschedule_requested'
      and (a.link_request_at is not null or (a.reminder_sent_at is null and m.intent is not null))
      and a.starts_at > ${now.toISOString()}
      ${professionalId ? sql`and a.professional_id = ${professionalId}` : sql``}
    order by intent, a.starts_at`);
  return rows.map((r) => ({
    appointmentId: r.id,
    clientId: r.client_id,
    clientName: r.client,
    service: r.service,
    when: slotLabel(new Date(r.starts_at), now),
    intent: r.intent,
    body: r.link_request_at
      ? linkRequestBody(r.intent, { date: r.pref_date, time: r.pref_time, period: r.pref_period })
      : r.body!,
    reminded: r.reminded,
  }));
}

/**
 * "Manter o horário": volta a aguardar confirmação e o aviso sai normal. Só enquanto o pedido solto ou do link está
 * aberto. Lembrete já enviado: marca o "não respondeu" como tratado, senão o salão seria avisado logo em seguida de
 * que a cliente, que pediu pelo link, não respondeu. O 2º aviso não olha essa marca e continua por sair.
 */
export async function keepLooseRequest(tx: Tx, id: string, now = new Date()): Promise<boolean> {
  const rows = await tx
    .update(appointments)
    .set({
      status: "pending_confirmation",
      replyAt: null,
      linkRequestAt: null,
      cancelAskedAt: null,
      noReplyAt: sql`case when ${appointments.reminderSentAt} is not null then ${now.toISOString()}::timestamptz end`,
    })
    .where(
      and(
        eq(appointments.id, id),
        eq(appointments.status, "reschedule_requested"),
        or(isNull(appointments.reminderSentAt), isNotNull(appointments.linkRequestAt)),
      ),
    )
    .returning({ id: appointments.id });
  return rows.length > 0;
}
