import { receiverForAppointment } from "@/features/payments/receiver";
import { and, eq, inArray } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, paymentAccounts, tenants } from "@/db/schema";
import { setStatus } from "@/features/appointments/core";
import { mpEnabled } from "@/features/payments/accounts";
import { payoutNeedsSetup, payoutOf } from "@/features/payments/payout";
import { fail, ok, type ActionResult } from "@/lib/errors";

/** Como a dona decide cobrar ao aprovar: nada, um sinal (centavos inteiros, de 1 até o preço) ou o valor total. */
export type ApprovePay = { kind: "none" } | { kind: "deposit"; cents: number } | { kind: "full" };

/**
 * "Espera meu ok": a dona aprova o agendamento do link. Sem pagamento vira `confirmed` (o mesmo estado de um horário que
 * a dona confirma no app). Com sinal ou valor total o horário continua `pending_confirmation` com `deposit_requested_cents`
 * (a confirmação à cliente leva o link ou a chave Pix, e o pagamento confirma). Em todos os casos a marca `awaiting_owner`
 * sai; só a partir daí a cliente pode receber mensagem. Só vale para agendamento do link ou da Agenda automática que ainda espera o ok.
 * Cobrar sem forma de receber (sem chave Pix, ou Mercado Pago desconectado) → `PAY_NO_WAY`.
 */
export async function approvePublicBooking(
  tx: Tx,
  appointmentId: string,
  pay: ApprovePay = { kind: "none" },
): Promise<ActionResult> {
  const waiting = and(
    eq(appointments.id, appointmentId),
    inArray(appointments.bookedVia, ["public", "ai"]),
    eq(appointments.awaitingOwner, true),
    eq(appointments.status, "pending_confirmation"),
  );
  let depositRequestedCents: number | undefined;
  if (pay.kind !== "none") {
    const [a] = await tx.select({ price: appointments.priceCents }).from(appointments).where(waiting);
    if (!a) return fail("NOT_FOUND");
    if (pay.kind === "deposit" && !(Number.isInteger(pay.cents) && pay.cents >= 1 && pay.cents <= a.price)) return fail("VALIDATION");
    if (pay.kind === "full" && a.price < 1) return fail("VALIDATION");
    const [t] = await tx
      .select({ mode: tenants.depositMode, pixKey: tenants.pixKey, account: paymentAccounts.status })
      .from(tenants)
      .leftJoin(paymentAccounts, eq(paymentAccounts.tenantId, tenants.id));
    const payout = payoutOf({ mode: t?.mode, pixKey: t?.pixKey, mpOn: mpEnabled(), accountActive: t?.account === "active" });
    // Quem aluga e tem Pix recebe direto, mesmo que o salão ainda não tenha como receber
    const own = (await receiverForAppointment(tx, appointmentId))?.payee === "professional";
    if (!own && payoutNeedsSetup(payout)) return fail("PAY_NO_WAY");
    depositRequestedCents = pay.kind === "full" ? a.price : pay.cents;
  }
  const rows = await tx
    .update(appointments)
    .set({
      awaitingOwner: false,
      status: depositRequestedCents ? "pending_confirmation" : "confirmed",
      ...(depositRequestedCents ? { depositRequestedCents } : {}),
    })
    .where(waiting)
    .returning({ id: appointments.id });
  return rows.length ? ok() : fail("NOT_FOUND");
}

/**
 * Recusa: primeiro trava o pedido (`for update`), depois cancela pelo caminho de sempre (`setStatus`, que libera o
 * horário e tira a marca no mesmo UPDATE: tirar antes faria o histórico gravar "aprovado" antes do "recusado").
 * Só uma decisão (Aprovar ou Recusar) vence, mesmo de dois aparelhos. `notifyClient` usa o
 * aviso de cancelamento já existente (sai depois da janela do Desfazer e respeita SAIR e a chave da Central).
 */
export async function refusePublicBooking(
  tx: Tx,
  appointmentId: string,
  now: Date,
  userId: string | null,
  notifyClient: boolean,
): Promise<ActionResult> {
  // Trava a linha: se o Aprovar de outro aparelho já levou, não sobra linha e nada é cancelado
  const claimed = await tx
    .select({ id: appointments.id })
    .from(appointments)
    .where(
      and(
        eq(appointments.id, appointmentId),
        inArray(appointments.bookedVia, ["public", "ai"]),
        eq(appointments.awaitingOwner, true),
        eq(appointments.status, "pending_confirmation"),
      ),
    )
    .for("update");
  if (!claimed.length) return fail("NOT_FOUND");
  const res = await setStatus(tx, appointmentId, "cancelled", now, userId, notifyClient);
  // Cancelamento que não passou desfaz a transação inteira
  if (!res.ok) throw new Error(`public_refuse_cancel_failed:${res.code}`);
  return ok();
}
