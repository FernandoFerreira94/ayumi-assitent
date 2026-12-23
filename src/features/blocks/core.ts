import { and, asc, eq, gt, inArray, isNull, lt, ne, not, or, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, blocks, clients, services } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { dayRange, toInstant } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import type { BlockInput, DaysBlockInput } from "./schema";

/** Serializa criação de agendamentos/bloqueios do mesmo estúdio (evita corrida entre as duas tabelas). */
export const lockTenant = (tx: Tx, tenantId: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${tenantId}))`);

/** Bloqueio que vale para a profissional: o dela ou o do salão todo (professional_id null). */
const blockFor = (professionalId: string) => or(isNull(blocks.professionalId), eq(blocks.professionalId, professionalId));

/**
 * `professionalId` null (padrão) = bloqueio do salão todo (ex.: feriado): confere os atendimentos de todas.
 * Com profissional, vale só para a agenda dela.
 */
export async function insertBlock(
  tx: Tx,
  tenantId: string,
  input: BlockInput,
  professionalId: string | null = null,
): Promise<ActionResult<{ id: string }>> {
  const startsAt = toInstant(input.date, input.start);
  const endsAt = toInstant(input.date, input.end);
  await lockTenant(tx, tenantId);
  const clash = await tx
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        ne(appointments.status, "cancelled"),
        lt(appointments.startsAt, endsAt),
        gt(appointments.endsAt, startsAt),
        professionalId ? eq(appointments.professionalId, professionalId) : undefined,
      ),
    )
    .limit(1);
  if (clash.length) return fail("HAS_APPOINTMENTS");
  const [row] = await tx
    .insert(blocks)
    .values({ tenantId, professionalId, startsAt, endsAt, reason: input.reason })
    .returning({ id: blocks.id });
  return ok({ id: row.id });
}

export type BlockClash = { id: string; clientName: string; serviceName: string; startsAt: Date };

/** Quem ainda vai ser atendido no período: concluído, faltou, cancelado e o que já terminou não contam. */
export function listClashes(
  tx: Tx,
  input: { date: string; endDate: string },
  professionalId: string | null,
  now: Date = new Date(),
): Promise<BlockClash[]> {
  return tx
    .select({ id: appointments.id, clientName: clients.name, serviceName: serviceLabel, startsAt: appointments.startsAt })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .innerJoin(services, eq(services.id, appointments.serviceId))
    .where(
      and(
        inArray(appointments.status, ["pending_confirmation", "confirmed", "reschedule_requested"]),
        lt(appointments.startsAt, dayRange(input.endDate)[1]),
        gt(appointments.endsAt, dayRange(input.date)[0]),
        gt(appointments.endsAt, now),
        professionalId ? eq(appointments.professionalId, professionalId) : undefined,
      ),
    )
    .orderBy(asc(appointments.startsAt));
}

/**
 * Um registro só, de 00:00 do primeiro dia a 00:00 do seguinte ao último. Com cliente marcado, recusa; `force`
 * grava mesmo assim (ninguém é cancelado nem avisado).
 */
export async function insertDaysBlock(
  tx: Tx,
  tenantId: string,
  input: DaysBlockInput,
  professionalId: string | null = null,
  force = false,
): Promise<ActionResult<{ id: string }>> {
  await lockTenant(tx, tenantId);
  if (!force && (await listClashes(tx, input, professionalId)).length) return fail("HAS_APPOINTMENTS");
  const [row] = await tx
    .insert(blocks)
    .values({
      tenantId,
      professionalId,
      startsAt: dayRange(input.date)[0],
      endsAt: dayRange(input.endDate)[1],
      reason: input.reason,
    })
    .returning({ id: blocks.id });
  return ok({ id: row.id });
}

export async function removeBlock(tx: Tx, id: string): Promise<ActionResult> {
  // evento importado do Google é somente leitura: some ao apagar no Google
  const rows = await tx
    .delete(blocks)
    .where(and(eq(blocks.id, id), eq(blocks.source, "app")))
    .returning({ id: blocks.id });
  return rows.length ? ok() : fail("NOT_ALLOWED");
}

/** Evento de fora (iPhone/Google) virou atendimento: some da agenda e deixa de ocupar o horário. */
export async function convertExternalBlock(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx
    .update(blocks)
    .set({ convertedAt: new Date() })
    .where(and(eq(blocks.id, id), inArray(blocks.source, ["google", "icloud"]), isNull(blocks.convertedAt)))
    .returning({ id: blocks.id });
  return rows.length > 0;
}

/** Bloqueios do período; com `professionalId`, só os dela e os do salão todo. */
export const listBlocks = (tx: Tx, [from, to]: [Date, Date], professionalId?: string) =>
  tx
    .select()
    .from(blocks)
    .where(
      and(
        lt(blocks.startsAt, to),
        gt(blocks.endsAt, from),
        isNull(blocks.convertedAt),
        professionalId ? blockFor(professionalId) : undefined,
      ),
    )
    .orderBy(asc(blocks.startsAt));

/**
 * Há algum bloqueio (da profissional ou do salão todo) cruzando [startsAt, endsAt)?
 * `held`: o intervalo que o atendimento já ocupa; o bloqueio que já o cobria (dia bloqueado com cliente marcado)
 * não impede trocar serviço ou duração. Quem chama só passa se o início e a profissional não mudam.
 */
export async function overlapsBlock(
  tx: Tx,
  professionalId: string,
  startsAt: Date,
  endsAt: Date,
  held?: { startsAt: Date; endsAt: Date },
) {
  const r = await tx
    .select({ id: blocks.id })
    .from(blocks)
    .where(
      and(
        lt(blocks.startsAt, endsAt),
        gt(blocks.endsAt, startsAt),
        isNull(blocks.convertedAt),
        blockFor(professionalId),
        held ? not(and(lt(blocks.startsAt, held.endsAt), gt(blocks.endsAt, held.startsAt))!) : undefined,
      ),
    )
    .limit(1);
  return r.length > 0;
}
