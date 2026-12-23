import { asc, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointmentEvents } from "@/db/schema";
import type { EventRow } from "./text";

/** Mudanças de um horário, na ordem em que aconteceram. */
export function listEvents(tx: Tx, appointmentId: string): Promise<EventRow[]> {
  return tx
    .select()
    .from(appointmentEvents)
    .where(eq(appointmentEvents.appointmentId, appointmentId))
    .orderBy(asc(appointmentEvents.id));
}
