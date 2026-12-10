import "server-only";
import { and, eq, inArray, isNotNull, lte } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { appointments, clients, paymentsOnline } from "@/db/schema";
import { setStatus } from "@/features/appointments/core";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { openingLabel } from "@/features/waitlist/rules";
import { appointmentPaidCents } from "@/features/wallet/core";
import { formatTime, todayStr } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";

/**
 * Reserva do link público (pagar adiantado) que venceu sem o pagamento: o horário volta a ficar livre.
 * Só pending_confirmation com o pedido ainda não coberto; cancela a cobrança aberta (um Pix pago depois vira
 * crédito, sem reabrir o horário) e avisa a dona. Roda a cada 5 min no worker, depois do runPaymentsSync.
 */
export async function releaseExpiredHolds(now: Date, push: PushPort | null): Promise<{ released: number }> {
  const tenantIds = await getDb()
    .selectDistinct({ id: appointments.tenantId })
    .from(appointments)
    .where(and(isNotNull(appointments.publicHoldUntil), lte(appointments.publicHoldUntil, now)));
  let released = 0;
  for (const { id: tenantId } of tenantIds) {
    try {
      released += await withTenant(tenantId, (tx) => releaseTenant(tx, now, push));
    } catch (e) {
      log("warn", "public_hold_release_failed", errCode(e));
    }
  }
  return { released };
}

async function releaseTenant(tx: Tx, now: Date, push: PushPort | null): Promise<number> {
  const due = await tx
    .select({
      id: appointments.id,
      status: appointments.status,
      requested: appointments.depositRequestedCents,
      startsAt: appointments.startsAt,
      clientName: clients.name,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(and(isNotNull(appointments.publicHoldUntil), lte(appointments.publicHoldUntil, now)))
    .for("update", { of: appointments });
  let n = 0;
  for (const a of due) {
    const paid = await appointmentPaidCents(tx, a.id);
    const unpaid = a.status === "pending_confirmation" && paid < (a.requested ?? 0);
    if (unpaid) {
      await setStatus(tx, a.id, "cancelled", now, null, false);
      await tx
        .update(paymentsOnline)
        .set({ status: "cancelled" })
        .where(and(eq(paymentsOnline.appointmentId, a.id), eq(paymentsOnline.status, "open")));
      n++;
    }
    // Pago ou já decidido por outro caminho: a reserva não vale mais, só sai a marca
    await tx.update(appointments).set({ publicHoldUntil: null }).where(eq(appointments.id, a.id));
    if (unpaid && push) {
      const day = todayStr(a.startsAt);
      await sendToAll(tx, push, {
        title: `${firstName(a.clientName) || "A cliente"} não pagou`,
        body: `O horário de ${openingLabel(day, formatTime(a.startsAt))} ficou livre de novo.`,
        url: `/agenda?d=${day}`,
        tag: "reserva-link-vencida",
      }).catch((e) => log("warn", "public_hold_push_failed", errCode(e)));
    }
  }
  return n;
}
