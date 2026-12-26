// Fora de actions.ts de propósito: exportada de um arquivo "use server" viraria endpoint que aceita qualquer tenantId
import "server-only";
import { getDb, withTenant } from "@/db/client";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import type { RescheduleNoticeResult } from "@/features/messaging/reschedule-result";
import { sendConfirmedRescheduleNotice, sendRescheduleNotice } from "@/features/messaging/reschedule-send";

/**
 * Manda o aviso de remarcação pelo WhatsApp do próprio estúdio. Nunca lança. `confirmedAt` = o horário já ficou
 * confirmado neste início: o aviso não pede confirmação.
 */
export async function notifyReschedule(tenantId: string, id: string, confirmedAt?: Date): Promise<RescheduleNoticeResult> {
  try {
    const wa = await loadWaTenant(getDb(), tenantId);
    const port = wa ? await messagingForTenant(wa) : null;
    return await withTenant(tenantId, (tx) =>
      confirmedAt
        ? sendConfirmedRescheduleNotice(tx, tenantId, id, confirmedAt, port)
        : sendRescheduleNotice(tx, tenantId, id, port),
    );
  } catch {
    return "error";
  }
}
