import "server-only";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { sendDueDepositNotices } from "@/features/messaging/deposit-send";
import { messagingForInstance } from "@/features/messaging/evolution";
import { errCode, log } from "@/lib/log";

/**
 * Pago no Mercado Pago: manda já o "Recebi seu sinal" pelo WhatsApp do estabelecimento, sem esperar a rodada de
 * 5 min do worker. Chamar depois do commit. Nunca lança: se falhar, o worker manda na próxima rodada.
 */
export async function sendDepositNoticesNow(tenantId: string, now = new Date()): Promise<void> {
  try {
    const [t] = await getDb()
      .select({ instance: tenants.whatsappInstance })
      .from(tenants)
      .where(eq(tenants.id, tenantId));
    const port = t?.instance ? messagingForInstance(t.instance) : null;
    if (!port) return;
    await withTenant(tenantId, (tx) => sendDueDepositNotices(tx, tenantId, port, now));
  } catch (e) {
    log("warn", "deposit_notice_now_failed", errCode(e));
  }
}
