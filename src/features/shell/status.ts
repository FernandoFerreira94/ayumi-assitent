import "server-only";
import { cache } from "react";
import { getDb, withTenant } from "@/db/client";
import { listPendencias } from "@/features/appointments/pendencias";
import { isGoogleConnected } from "@/features/google/server";
import { adminForTenant, loadWaTenant } from "@/features/messaging/provider";

export type WhatsAppState = "open" | "other" | "unavailable";

export async function whatsappState(tenantId: string): Promise<WhatsAppState> {
  try {
    const t = await loadWaTenant(getDb(), tenantId);
    const admin = t ? adminForTenant(t) : null;
    if (!admin) return "unavailable";
    return (await admin.state()) === "open" ? "open" : "other";
  } catch {
    return "unavailable";
  }
}

/** O sino e o menu do avatar mostram o mesmo estado: cache() faz uma consulta só por pedido. */
export const shellStatus = cache(async (tenantId: string) => {
  const [google, whatsapp] = await Promise.all([isGoogleConnected(tenantId), whatsappState(tenantId)]);
  const pendencias = await withTenant(tenantId, (tx) => listPendencias(tx, new Date(), google));
  return { google, whatsapp, pendencias };
});
