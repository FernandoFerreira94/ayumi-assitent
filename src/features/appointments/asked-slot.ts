import "server-only";
import { eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import { paidCentsSql } from "@/features/wallet/core";
import { acceptsAsked } from "@/features/appointments/reschedule-rules";

/** O horário novo é o que a cliente pediu? Ler antes de mover, que zera o pedido. */
export async function isAskedSlot(tx: Tx, id: string, startsAt: Date): Promise<boolean> {
  const [a] = await tx
    .select({
      status: appointments.status,
      startsAt: appointments.startsAt,
      prefDate: appointments.reschedulePrefDate,
      prefTime: appointments.reschedulePrefTime,
      cancelAskedAt: appointments.cancelAskedAt,
      depositRequestedCents: appointments.depositRequestedCents,
      paidCents: paidCentsSql,
    })
    .from(appointments)
    .where(eq(appointments.id, id));
  return !!a && acceptsAsked(a, startsAt);
}
