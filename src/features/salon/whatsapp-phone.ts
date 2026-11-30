import "server-only";
import { adminFromEnv } from "@/features/messaging/evolution-admin";
import { phoneFromWhatsapp } from "./schema";

/** Número do WhatsApp conectado, para sugerir no telefone comercial. Sem conexão ou lento = sem sugestão. */
export async function suggestBusinessPhone(instance: string | null): Promise<string | null> {
  const admin = adminFromEnv();
  if (!admin || !instance) return null;
  try {
    const n = await Promise.race([admin.number(instance), new Promise<null>((r) => setTimeout(() => r(null), 2500))]);
    return phoneFromWhatsapp(n);
  } catch {
    return null;
  }
}
