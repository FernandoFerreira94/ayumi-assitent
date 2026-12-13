import { withTenant } from "@/db/client";
import { mayEditAppointments } from "./guard";
import type { Actor } from "./permissions";

/** `mayEditAppointments` para a ação que ainda não abriu transação. Dona e gerente nem consultam o banco. */
export async function mayActOnAppointment(actor: Actor & { tenantId: string }, appointmentId: string): Promise<boolean> {
  return actor.role !== "professional" || withTenant(actor.tenantId, (tx) => mayEditAppointments(tx, actor, [appointmentId]));
}
