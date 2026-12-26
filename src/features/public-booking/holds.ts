import "server-only";
import { and, eq, inArray, isNotNull, isNull, lte } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { SYSTEM } from "@/db/author";
import { appointments, clients, depositProofs, paymentsOnline } from "@/db/schema";
import { setStatus } from "@/features/appointments/core";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { appointmentRecipients } from "@/features/push/recipients";
import { membersOf } from "@/features/team/membership";
import { openingLabel } from "@/features/waitlist/rules";
import { appointmentPaidCents } from "@/features/wallet/core";
import { formatTime, todayStr } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";

/** Folga depois do fim da reserva (um Pix pago no último minuto ainda precisa do webhook ou do sync para chegar). */
export const HOLD_GRACE_MIN = 5;

/**
 * Reserva do link público (pagar adiantado) que venceu sem o pagamento: o horário volta a ficar livre.
 * Só 5 min depois do fim da reserva (`HOLD_GRACE_MIN`; a cobrança continua vencendo no fim dela). Só pending_confirmation com o pedido ainda não coberto; cancela a cobrança aberta (um Pix pago depois vira
 * crédito, sem reabrir o horário) e avisa a dona. Com comprovante do Pix esperando decisão, não libera (até o horário começar).
 * Roda a cada 5 min no worker, depois do runPaymentsSync.
 */
export async function releaseExpiredHolds(now: Date, push: PushPort | null): Promise<{ released: number }> {
  const cutoff = new Date(now.getTime() - HOLD_GRACE_MIN * 60_000);
  const tenantIds = await getDb()
    .selectDistinct({ id: appointments.tenantId })
    .from(appointments)
    .where(and(isNotNull(appointments.publicHoldUntil), lte(appointments.publicHoldUntil, cutoff)));
  let released = 0;
  for (const { id: tenantId } of tenantIds) {
    try {
      // Os avisos saem depois do commit: falha de push não desfaz a liberação do horário
      const { n, notices } = await withTenant(tenantId, (tx) => releaseTenant(tx, now, cutoff), SYSTEM);
      released += n;
      if (push && notices.length) {
        // Equipe lida antes da transação do envio; sem a lista, o aviso vai a todos os aparelhos
        const members = await membersOf(tenantId).catch(() => null);
        await withTenant(tenantId, async (tx) => {
          for (const { professionalId, ...m } of notices) {
            const only = members?.length ? appointmentRecipients(members, professionalId) : undefined;
            await sendToAll(tx, push, m, only).catch((e) => log("warn", "public_hold_push_failed", errCode(e)));
          }
        }).catch((e) => log("warn", "public_hold_push_failed", errCode(e)));
      }
    } catch (e) {
      log("warn", "public_hold_release_failed", errCode(e));
    }
  }
  return { released };
}

type Notice = { title: string; body: string; url: string; tag: string; professionalId: string };

async function proofWaiting(tx: Tx, appointmentId: string): Promise<boolean> {
  const [p] = await tx
    .select({ id: depositProofs.id })
    .from(depositProofs)
    .where(
      and(
        eq(depositProofs.appointmentId, appointmentId),
        isNull(depositProofs.resolvedAt),
        inArray(depositProofs.status, ["short", "unreadable"]),
      ),
    )
    .limit(1);
  return !!p;
}

async function releaseTenant(tx: Tx, now: Date, cutoff: Date): Promise<{ n: number; notices: Notice[] }> {
  const due = await tx
    .select({
      id: appointments.id,
      status: appointments.status,
      requested: appointments.depositRequestedCents,
      startsAt: appointments.startsAt,
      professionalId: appointments.professionalId,
      clientName: clients.name,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(and(isNotNull(appointments.publicHoldUntil), lte(appointments.publicHoldUntil, cutoff)))
    .for("update", { of: appointments });
  let n = 0;
  const notices: Notice[] = [];
  for (const a of due) {
    const paid = await appointmentPaidCents(tx, a.id);
    const unpaid = a.status === "pending_confirmation" && paid < (a.requested ?? 0);
    if (unpaid) {
      // Comprovante esperando a pessoa decidir segura o horário; a marca fica e a próxima rodada confere de novo
      if (a.startsAt > now && (await proofWaiting(tx, a.id))) continue;
      const r = await setStatus(tx, a.id, "cancelled", now, null, false);
      if (!r.ok) {
        // Não cancelou: mantém a reserva marcada e tenta de novo na próxima rodada
        log("warn", "public_hold_cancel_failed", { appointmentId: a.id, code: r.code });
        continue;
      }
      await tx
        .update(paymentsOnline)
        .set({ status: "cancelled" })
        .where(and(eq(paymentsOnline.appointmentId, a.id), eq(paymentsOnline.status, "open")));
      n++;
      const day = todayStr(a.startsAt);
      notices.push({
        title: `${firstName(a.clientName) || "A cliente"} não pagou`,
        body: `O horário de ${openingLabel(day, formatTime(a.startsAt))} ficou livre de novo.`,
        url: `/agenda?d=${day}`,
        tag: "reserva-link-vencida",
        professionalId: a.professionalId,
      });
    }
    // Pago ou já decidido por outro caminho: a reserva não vale mais, só sai a marca
    await tx.update(appointments).set({ publicHoldUntil: null }).where(eq(appointments.id, a.id));
  }
  return { n, notices };
}
