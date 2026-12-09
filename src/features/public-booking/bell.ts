import { and, desc, eq, gt, inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, clients } from "@/db/schema";

/**
 * Agendamentos que a cliente fez pelo link e ainda vão acontecer, dos últimos `days` dias (mesmo horizonte do sino).
 * Cancelado, concluído ou que já passou saem sozinhos da lista.
 */
export async function listRecentPublicBookings(tx: Tx, now: Date, days: number) {
  return tx
    .select({ id: appointments.id, clientId: clients.id, clientName: clients.name, startsAt: appointments.startsAt })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(
      and(
        eq(appointments.bookedVia, "public"),
        inArray(appointments.status, ["pending_confirmation", "confirmed"]),
        gt(appointments.startsAt, now),
        gt(appointments.createdAt, new Date(now.getTime() - days * 86_400_000)),
      ),
    )
    .orderBy(desc(appointments.createdAt))
    .limit(10);
}
