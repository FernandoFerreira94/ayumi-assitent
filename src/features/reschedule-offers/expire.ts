import { and, eq, isNotNull, lt } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients, rescheduleOffers } from "@/db/schema";
import { ANSWER_WINDOW_HOURS } from "@/features/messaging/ai-policy";
import type { PushPort } from "@/features/push/port";
import { sendToAll } from "@/features/push/core";
import { appointmentRecipients, type Member } from "@/features/push/recipients";
import { firstName } from "@/lib/names";

/**
 * Oferta enviada há mais de 12 h sem resposta: vira `expired` e a profissional é avisada. Só as já enviadas
 * (com `question_external_id`); a guardada da noite ainda não saiu.
 * Com `members` (equipe lida antes da transação) o aviso vai à profissional do horário, dona e gerente.
 */
export async function expireRescheduleOffers(
  tx: Tx,
  now: Date,
  push: PushPort | null,
  members?: readonly Member[],
): Promise<number> {
  const cutoff = new Date(now.getTime() - ANSWER_WINDOW_HOURS * 3_600_000);
  const rows = await tx
    .update(rescheduleOffers)
    .set({ status: "expired" })
    .where(
      and(
        eq(rescheduleOffers.status, "open"),
        isNotNull(rescheduleOffers.questionExternalId),
        lt(rescheduleOffers.questionAt, cutoff),
      ),
    )
    .returning({ appointmentId: rescheduleOffers.appointmentId });
  if (push)
    for (const { appointmentId } of rows) {
      const [c] = await tx
        .select({ name: clients.name, professionalId: appointments.professionalId })
        .from(appointments)
        .innerJoin(clients, eq(clients.id, appointments.clientId))
        .where(eq(appointments.id, appointmentId));
      if (c)
        await sendToAll(
          tx,
          push,
          {
            title: `${firstName(c.name)} não respondeu aos horários`,
            body: "Combine outro horário pela conversa.",
            url: "/pendencias",
            tag: `reschedule-offer-${appointmentId}`,
          },
          members && appointmentRecipients(members, c.professionalId),
        ).catch(() => undefined);
    }
  return rows.length;
}

