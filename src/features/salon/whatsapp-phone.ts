import "server-only";
import { getDb } from "@/db/client";
import { adminForTenant, loadWaTenant } from "@/features/messaging/provider";
import { phoneFromWhatsapp } from "./schema";

/** Número do WhatsApp conectado, para sugerir no telefone comercial. Sem conexão ou lento = sem sugestão. */
export async function suggestBusinessPhone(tenantId: string): Promise<string | null> {
  try {
    const t = await loadWaTenant(getDb(), tenantId);
    const admin = t ? adminForTenant(t) : null;
    if (!admin) return null;
    const n = await Promise.race([admin.number(), new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
    return phoneFromWhatsapp(n);
  } catch {
    return null;
  }
}
