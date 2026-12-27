import "server-only";
import { and, eq, inArray, sql, type AnyColumn } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import { moveAppointment } from "@/features/appointments/core";
import { isReserved } from "@/features/appointments/reservation";
import { loadFreeSlots } from "@/features/hours/free";
import { replaceOpenOffers } from "@/features/reschedule-offers/state";
import { paidCentsSql } from "@/features/wallet/core";
import { todayStr, toInstant } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import type { NextRow } from "./home";

/** O miolo de remarcar e de pedir mudança, reaproveitado pela Agenda automática. A linha já foi achada e travada. */

/** O horário não mudou desde que foi lido: mesma linha, mesmo início, ainda em aberto. */
export const stillSeen = (row: NextRow) =>
  and(
    eq(appointments.id, row.id),
    eq(appointments.startsAt, row.startsAt),
    inArray(appointments.status, ["pending_confirmation", "confirmed", "reschedule_requested"]),
  );

/** Dias com horário para este atendimento: mesma duração e profissional, sem contar o lugar que ele já ocupa. */
export function slotsFor(tx: Tx, row: NextRow, from: string, days: number, now: Date) {
  const durationMin = (row.endsAt.getTime() - row.startsAt.getTime()) / 60_000 + row.bufferMin;
  return loadFreeSlots(tx, { from, days, durationMin, now, professionalId: row.professionalId, ignoreId: row.id });
}

/** Erros da agenda da dona nos termos de quem está no link. */
export function forClient(res: Extract<ActionResult, { ok: false }>): ActionResult<never> {
  if (res.code === "NOT_ALLOWED") return fail("APPOINTMENT_CLOSED");
  // O cliente não pode saber de reserva alheia, só que o horário não está livre
  if (res.code === "SLOT_RESERVED") return fail("SLOT_TAKEN", "time");
  return fail(res.code, res.field);
}

/** Muda o horário na hora, mantendo serviço, valor, duração e profissional. */
export async function moveInCore(
  tx: Tx,
  tenantId: string,
  row: NextRow,
  to: { date: string; time: string },
  now: Date,
): Promise<ActionResult<{ startsAt: Date; confirmed: boolean }>> {
  const free = await slotsFor(tx, row, to.date, 1, now);
  if (!free.some((d) => d.times.includes(to.time)) || to.date < todayStr(now)) return fail("SLOT_TAKEN", "time");
  // Lido antes de mover, que zera o status
  const [before] = await tx
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      depositRequestedCents: appointments.depositRequestedCents,
      paidCents: paidCentsSql,
    })
    .from(appointments)
    .where(eq(appointments.id, row.id));
  // Reserva com sinal em aberto continua reserva, senão o link do sinal não sai (APPOINTMENT_CLOSED)
  const confirmed = !isReserved(before!, now);
  const startsAt = toInstant(to.date, to.time);
  const endsAt = new Date(startsAt.getTime() + (row.endsAt.getTime() - row.startsAt.getTime()));
  const moved = await moveAppointment(tx, tenantId, row.id, startsAt, endsAt, "now");
  if (!moved.ok) return forClient(moved);
  // Foi o cliente que escolheu o horário: já está confirmado por ele. O aviso sai da fila já na gravação
  if (confirmed)
    await tx.update(appointments).set({ status: "confirmed", rescheduleNoticeAt: null }).where(eq(appointments.id, row.id));
  return ok({ startsAt, confirmed });
}

/** Grava o pedido por inteiro: o novo substitui o anterior, então cancelar não deixa dia preferido e vice-versa. */
export async function requestInCore(
  tx: Tx,
  row: NextRow,
  pref: { date: string; time: string } | null,
  via: "public" | "ai",
  now: Date,
): Promise<boolean> {
  // Com aviso de remarcação na fila, os avisos gravados são do horário antigo (o zeramento ficava para o envio)
  const unlessQueued = (column: AnyColumn) => sql`case when ${appointments.rescheduleNoticeAt} is null then ${column} end`;
  const rows = await tx
    .update(appointments)
    .set({
      status: "reschedule_requested",
      replyAt: now,
      cancelAskedAt: pref ? null : now,
      linkRequestAt: via === "public" ? now : null,
      aiRequestAt: via === "ai" ? now : null,
      reschedulePrefDate: pref?.date ?? null,
      reschedulePrefTime: pref?.time ?? null,
      reschedulePrefPeriod: null,
      reschedulePrefAt: pref ? now : null,
      // Aviso de remarcação do salão ainda na fila: ao sair, zeraria o pedido. O cliente acabou de ver este horário
      rescheduleNoticeAt: null,
      notifiedStartsAt: row.startsAt,
      reminderSentAt: unlessQueued(appointments.reminderSentAt),
      nudgeSentAt: unlessQueued(appointments.nudgeSentAt),
      noReplyAt: unlessQueued(appointments.noReplyAt),
    })
    .where(stillSeen(row))
    .returning({ id: appointments.id });
  // Responder "1" a uma oferta antiga moveria um horário que agora tem um pedido
  if (rows.length) await replaceOpenOffers(tx, row.id);
  return rows.length > 0;
}
