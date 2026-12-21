import "server-only";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointments } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { owedCentsSql, paidCentsSql } from "@/features/wallet/core";
import { mpEnabled } from "./accounts";
import { canRequestDeposit, validDepositCents } from "./deposit-request";
import { hasPixKey } from "./payout";
import { receiverForAppointment } from "./receiver";
import { sendDepositLinkNow } from "./scheduled-link";

/**
 * "Pedir sinal" depois de agendar: grava o valor pedido no horário e manda a cobrança pelo caminho de sempre (horário pendente ou já confirmado: o status nunca muda)
 * (`sendDepositLinkNow`: link do Mercado Pago ou chave Pix + copia e cola, trava contra envio duplo). Se nada saiu,
 * o pedido é desfeito, para a dona tentar de novo e o worker não cobrar sozinho um sinal que ela não viu sair.
 */
export async function requestDepositNow(
  tenantId: string,
  appointmentId: string,
  cents: number,
  now = new Date(),
): Promise<ActionResult> {
  const { a, receiver } = await withTenant(tenantId, async (tx) => {
    const [row] = await tx
      .select({
        status: appointments.status,
        startsAt: appointments.startsAt,
        requested: appointments.depositRequestedCents,
        paid: paidCentsSql,
        owed: owedCentsSql,
      })
      .from(appointments)
      .where(eq(appointments.id, appointmentId));
    return { a: row, receiver: row ? await receiverForAppointment(tx, appointmentId) : null };
  });
  if (!a) return fail("NOT_FOUND");
  if (a.requested) return fail("DEPOSIT_ALREADY_REQUESTED");
  const rule = { status: a.status, startsAt: a.startsAt, requestedCents: a.requested, paidCents: a.paid, owedCents: a.owed };
  if (!canRequestDeposit(rule, now)) return fail("APPOINTMENT_CLOSED");
  if (!validDepositCents(cents, a.owed)) return fail("VALIDATION", "depositAmount");
  const online = receiver?.mode === "mercadopago" && mpEnabled();
  if (!online && !hasPixKey(receiver)) return fail("PAY_NO_WAY");

  // Só grava se ninguém pediu no meio tempo (outro aparelho, folha velha aberta)
  const claimed = await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ depositRequestedCents: cents, depositLinkAt: null })
      .where(
        and(
          eq(appointments.id, appointmentId),
          isNull(appointments.depositRequestedCents),
          inArray(appointments.status, ["pending_confirmation", "confirmed"]),
        ),
      )
      .returning({ id: appointments.id }),
  );
  if (!claimed.length) return fail("DEPOSIT_ALREADY_REQUESTED");

  const o = await sendDepositLinkNow(tenantId, appointmentId, now, { allowConfirmed: true });
  if (o.r === "sent") return ok();
  await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({ depositRequestedCents: null })
      .where(and(eq(appointments.id, appointmentId), eq(appointments.depositRequestedCents, cents))),
  ).catch((e) => log("warn", "deposit_request_undo_failed", errCode(e)));
  return fail(o.code ?? "UNKNOWN");
}
