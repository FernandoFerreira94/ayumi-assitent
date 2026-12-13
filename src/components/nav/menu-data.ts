import { cache } from "react";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { icloudCalendars, tenants } from "@/db/schema";
import { isPlatformAdmin } from "@/features/admin/access";
import { countPendencias } from "@/features/appointments/pendencias";
import { shellStatus } from "@/features/shell/status";
import { unreadSupportReplies } from "@/features/support/core";
import { requireTenant } from "@/lib/tenant";

/** Dados do menu do avatar (celular) e do menu lateral (tablet/desktop). `cache`: uma consulta por pedido. */
export const getMenuData = cache(async () => {
  const { tenantId, userId, userName, userEmail } = await requireTenant();
  const [{ whatsapp, google, pendencias }, [tenant], { supportUnread, icloud }] = await Promise.all([
    shellStatus(tenantId),
    getDb()
      .select({
        name: tenants.name,
        ownerName: tenants.ownerName,
        calendarToken: tenants.calendarTokenHash,
        locationSource: tenants.locationSource,
        address: tenants.address,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId)),
    withTenant(tenantId, async (tx) => ({
      supportUnread: await unreadSupportReplies(tx),
      icloud: (await tx.select({ id: icloudCalendars.id }).from(icloudCalendars).limit(1)).length > 0,
    })),
  ]);
  return {
    userName: tenant?.ownerName || userName,
    userEmail,
    studioName: tenant?.name ?? null,
    whatsapp,
    /** Calendário ligado: Google ou iPhone (link assinado ou calendário do iCloud), igual à linha de Ajustes. */
    calendar: google || !!tenant?.calendarToken || icloud,
    /** Localização do aparelho ligada (previsão do tempo do bom dia). */
    locationOn: tenant?.locationSource === "device",
    hasAddress: Boolean(tenant?.address?.trim()),
    pendencias: countPendencias(pendencias),
    /** Respostas do suporte ainda não lidas: número no item "Ajuda e suporte" do menu do avatar (desktop). */
    supportUnread,
    // Só o booleano vai para o cliente; a lista de ids fica no servidor
    isAdmin: isPlatformAdmin(userId),
  };
});

export type MenuData = Awaited<ReturnType<typeof getMenuData>>;
