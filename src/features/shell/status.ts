import "server-only";
import { cache } from "react";
import { getDb, withTenant } from "@/db/client";
import { listPendencias } from "@/features/appointments/pendencias";
import { connectedProfessionalIds, isGoogleConnected } from "@/features/google/server";
import { adminForTenant, loadWaTenant } from "@/features/messaging/provider";
import { calendarProfessionalId } from "@/features/team/professional-server";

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

/**
 * O sino e o menu do avatar mostram o mesmo estado: cache() faz uma consulta só por pedido.
 * `google` é o Google de quem está logado (a profissional dele; owner/admin sem ligação: a padrão);
 * as pendências de sincronização olham todas as profissionais conectadas do salão.
 * `ownAgenda` (login de profissional, `ownAgendaId`): as pendências contam só os atendimentos dela.
 */
export const shellStatus = cache(async (tenantId: string, professionalId: string | null, ownAgenda?: string) => {
  const viewer = await calendarProfessionalId({ tenantId, professionalId });
  const [google, googleProfessionals, whatsapp] = await Promise.all([
    isGoogleConnected(viewer),
    connectedProfessionalIds(tenantId),
    whatsappState(tenantId),
  ]);
  const pendencias = await withTenant(tenantId, (tx) => listPendencias(tx, new Date(), googleProfessionals, ownAgenda));
  return { google, whatsapp, pendencias };
});
