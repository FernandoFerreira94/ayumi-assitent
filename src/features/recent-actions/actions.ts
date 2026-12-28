"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { staffAuthor } from "@/db/author";
import { notifyReschedule } from "@/features/appointments/notify-reschedule";
import { syncAppointmentSafe } from "@/features/google/server";
import type { SyncResult } from "@/features/google/sync";
import { sendBookingMessage, type BookingMessageResult } from "@/features/messaging/booking-send";
import type { RescheduleNoticeResult } from "@/features/messaging/reschedule-result";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { isTenantReadOnly, requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import type { RecentAction } from "./rules";
import { loadRecentActions } from "./store";
import { previewUndo, undoSeen, type UndoPreview } from "./preview";

/** A lista "Últimas ações" de quem está logado. Conta só para consulta vê, sem agir. */
export async function loadRecent(): Promise<ActionResult<{ items: RecentAction[]; readOnly: boolean }>> {
  const me = await requireTenant();
  try {
    const items = await withTenant(me.tenantId, (tx) => loadRecentActions(tx, me, new Date()));
    return ok({ items, readOnly: await isTenantReadOnly(me.tenantId) });
  } catch {
    return fail("UNKNOWN");
  }
}

const actionId = z.string().regex(/^(e:\d{1,15}|[pr]:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i);

/** O que o Desfazer (ou Refazer) vai fazer, para a tela de conferência. Nada é gravado nem enviado. */
export async function previewRecent(id: string): Promise<ActionResult<UndoPreview>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const p = actionId.safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    return await withTenant(me.tenantId, (tx) => previewUndo(tx, me, p.data), staffAuthor(me));
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Desfaz (ou refaz, com o `redoId`) uma ação. `notifyClient` = a caixa "Avisar o cliente no WhatsApp" marcada.
 * Retorno das mensagens (null = não era para sair): `notice`, o aviso de horário mudado; `booking`, a mensagem de
 * agendamento ao trazer de volta um cancelado (`failed` ou `skipped` = o cliente não recebeu, a tela avisa).
 * `selo` = o do resumo confirmado: se o horário mudou desde então, nada é feito (CHANGED).
 */
export async function undoRecent(
  id: string,
  notifyClient = false,
  selo?: string,
): Promise<
  ActionResult<{
    redoId: string | null;
    message: string;
    sync: SyncResult;
    notice: RescheduleNoticeResult | null;
    booking: BookingMessageResult | null;
  }>
> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const p = z
    .object({ id: actionId, notifyClient: z.boolean(), selo: z.string().max(2000).optional() })
    .safeParse({ id, notifyClient, selo });
  if (!p.success) return fail("VALIDATION");
  try {
    const res = await withTenant(
      me.tenantId,
      (tx) => undoSeen(tx, me, p.data.id, p.data.notifyClient, p.data.selo),
      staffAuthor(me),
    );
    if (!res.ok) return res;
    revalidatePath("/agenda");
    revalidatePath("/agendamentos");
    revalidatePath("/calendario");
    revalidatePath("/pendencias");
    revalidatePath("/financeiro");
    revalidatePath("/clientes");
    const { appointmentId, redoId, message, send } = res.data;
    const sync = await syncAppointmentSafe(me.tenantId, appointmentId);
    const notice = send === "moved" ? await notifyReschedule(me.tenantId, appointmentId) : send === "off" ? "off" : null;
    const booking = send === "booking" ? await sendBookingMessage(me.tenantId, appointmentId) : null;
    return ok({ redoId, message, sync, notice, booking });
  } catch {
    return fail("UNKNOWN");
  }
}
