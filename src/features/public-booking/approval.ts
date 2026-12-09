import { and, eq } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments } from "@/db/schema";
import { setStatus } from "@/features/appointments/core";
import { fail, ok, type ActionResult } from "@/lib/errors";

/**
 * "Espera meu ok": a dona aprova o agendamento do link. Vira `confirmed` (o mesmo estado de um horário que a dona
 * confirma no app) e a marca `awaiting_owner` sai; só a partir daí a cliente pode receber mensagem.
 * Só vale para agendamento do link que ainda espera o ok (tocar duas vezes não faz nada na segunda).
 */
export async function approvePublicBooking(tx: Tx, appointmentId: string): Promise<ActionResult> {
  const rows = await tx
    .update(appointments)
    .set({ awaitingOwner: false, status: "confirmed" })
    .where(
      and(
        eq(appointments.id, appointmentId),
        eq(appointments.bookedVia, "public"),
        eq(appointments.awaitingOwner, true),
        eq(appointments.status, "pending_confirmation"),
      ),
    )
    .returning({ id: appointments.id });
  return rows.length ? ok() : fail("NOT_FOUND");
}

/**
 * Recusa: primeiro pega o pedido (UPDATE condicional que tira a marca), depois cancela pelo caminho de sempre
 * (`setStatus`, que libera o horário). Só uma decisão (Aprovar ou Recusar) vence, mesmo de dois aparelhos. `notifyClient` usa o
 * aviso de cancelamento já existente (sai depois da janela do Desfazer e respeita SAIR e a chave da Central).
 */
export async function refusePublicBooking(
  tx: Tx,
  appointmentId: string,
  now: Date,
  userId: string | null,
  notifyClient: boolean,
): Promise<ActionResult> {
  // Pega o pedido de forma atômica: se o Aprovar de outro aparelho já levou, não sobra linha e nada é cancelado
  const claimed = await tx
    .update(appointments)
    .set({ awaitingOwner: false })
    .where(
      and(
        eq(appointments.id, appointmentId),
        eq(appointments.bookedVia, "public"),
        eq(appointments.awaitingOwner, true),
        eq(appointments.status, "pending_confirmation"),
      ),
    )
    .returning({ id: appointments.id });
  if (!claimed.length) return fail("NOT_FOUND");
  const res = await setStatus(tx, appointmentId, "cancelled", now, userId, notifyClient);
  // Desfaz o "pegar" junto (a transação inteira volta) se o cancelamento não passou
  if (!res.ok) throw new Error(`public_refuse_cancel_failed:${res.code}`);
  return ok();
}
