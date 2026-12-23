import { and, asc, eq, getTableColumns, gt, gte, inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointmentEvents, appointments, clients, professionals } from "@/db/schema";
import { SCHEDULE_KINDS } from "./changes";
import type { EventRow } from "./text";

/** Mudanças de um horário, na ordem em que aconteceram. */
export function listEvents(tx: Tx, appointmentId: string): Promise<EventRow[]> {
  return tx
    .select()
    .from(appointmentEvents)
    .where(eq(appointmentEvents.appointmentId, appointmentId))
    .orderBy(asc(appointmentEvents.id));
}

/** Até quando para trás o sino conta uma mudança. */
export const bellChangesSince = (now: Date): Date => new Date(now.getTime() - 72 * 3_600_000);

export type ChangeGroup = { appointmentId: string; client: { id: string; name: string }; rows: EventRow[] };

/**
 * Mudanças de agenda desde `since`, juntas por horário (linhas em ordem de id), a mexida mais recente primeiro.
 * Horário que já passou fica fora. Sem limite: quem sabe o que cada pessoa vê é quem chama.
 */
export async function listAgendaChanges(tx: Tx, now: Date, since: Date): Promise<ChangeGroup[]> {
  const rows = await tx
    .select({ event: getTableColumns(appointmentEvents), clientId: clients.id, clientName: clients.name })
    .from(appointmentEvents)
    .innerJoin(appointments, eq(appointments.id, appointmentEvents.appointmentId))
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(
      and(
        inArray(appointmentEvents.kind, [...SCHEDULE_KINDS]),
        gte(appointmentEvents.createdAt, since),
        gt(appointments.startsAt, now),
      ),
    )
    .orderBy(asc(appointmentEvents.id));

  const groups = new Map<string, ChangeGroup>();
  for (const { event, clientId, clientName } of rows) {
    const group = groups.get(event.appointmentId) ?? {
      appointmentId: event.appointmentId,
      client: { id: clientId, name: clientName },
      rows: [],
    };
    group.rows.push(event);
    groups.set(event.appointmentId, group);
  }
  return [...groups.values()].sort((a, b) => b.rows.at(-1)!.id - a.rows.at(-1)!.id);
}

/** Nome de cada profissional do salão, para as frases que citam alguém. */
export async function professionalNames(tx: Tx): Promise<Map<string, string>> {
  const pros = await tx.select({ id: professionals.id, name: professionals.displayName }).from(professionals);
  return new Map(pros.map((p) => [p.id, p.name]));
}
