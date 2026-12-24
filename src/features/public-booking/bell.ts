import { and, desc, eq, gt, inArray, or } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients } from "@/db/schema";

/**
 * Agendamentos que a cliente fez pelo link e ainda vão acontecer, dos últimos `days` dias (mesmo horizonte do sino).
 * `holdUntil` = reserva do pagar-agora ainda esperando o pagamento (vira aviso "Aguardando pagamento"; vencida, o worker cancela e a linha sai).
 * Com `professionalId`, só a agenda dela.
 * Cancelado, concluído ou que já passou saem sozinhos da lista. `awaitingOwner` = espera o Aprovar/Recusar da dona.
 */
export async function listRecentPublicBookings(tx: Tx, now: Date, days: number, professionalId?: string) {
  return tx
    .select({ id: appointments.id, clientId: clients.id, clientName: clients.name, startsAt: appointments.startsAt, awaitingOwner: appointments.awaitingOwner, holdUntil: appointments.publicHoldUntil })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(
      and(
        eq(appointments.bookedVia, "public"),
        inArray(appointments.status, ["pending_confirmation", "confirmed"]),
        gt(appointments.startsAt, now),
        professionalId ? eq(appointments.professionalId, professionalId) : undefined,
        // Quem espera o ok da dona fica no sino até ela decidir (ou o horário passar), por mais velho que seja o pedido
        or(eq(appointments.awaitingOwner, true), gt(appointments.createdAt, new Date(now.getTime() - days * 86_400_000))),
      ),
    )
    .orderBy(desc(appointments.createdAt))
    .limit(10);
}
