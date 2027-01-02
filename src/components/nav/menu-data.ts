import { cache } from "react";
import { count, eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { icloudCalendars, professionals, tenants } from "@/db/schema";
import { isPlatformAdmin } from "@/features/admin/access";
import { countPendencias } from "@/features/appointments/pendencias";
import { duetEnabled } from "@/features/duet/flag";
import { shellStatus } from "@/features/shell/status";
import { ownAgendaId } from "@/features/team/permissions";
import { offerActorOf } from "@/features/wallet/offer-actor";
import { unreadTickets } from "@/features/chamados/core";
import { requireTenant } from "@/lib/tenant";

/** Dados do menu do avatar (celular) e do menu lateral (tablet/desktop). `cache`: uma consulta por pedido. */
export const getMenuData = cache(async () => {
  const me = await requireTenant();
  const { tenantId, userId, userName, userEmail, professionalId, role } = me;
  const [{ whatsapp, google, pendencias }, [tenant], { supportUnread, icloud, ownsOffers }, [actives]] = await Promise.all([
    shellStatus(tenantId, professionalId, ownAgendaId(me)),
    getDb()
      .select({
        name: tenants.name,
        ownerName: tenants.ownerName,
        calendarToken: tenants.calendarTokenHash,
        locationSource: tenants.locationSource,
      })
      .from(tenants)
      .where(eq(tenants.id, tenantId)),
    withTenant(tenantId, async (tx) => ({
      supportUnread: (await unreadTickets(tx, { userId, role })).count,
      icloud: (await tx.select({ id: icloudCalendars.id }).from(icloudCalendars).limit(1)).length > 0,
      ownsOffers: role === "professional" && (await offerActorOf(tx, me)) !== null,
    })),
    withTenant(tenantId, (tx) => tx.select({ n: count() }).from(professionals).where(eq(professionals.active, true))),
  ]);
  return {
    role,
    userName: tenant?.ownerName || userName,
    userEmail,
    studioName: tenant?.name ?? null,
    whatsapp,
    /** Calendário ligado: Google ou iPhone (link assinado ou calendário do iCloud), igual à linha de Ajustes. */
    calendar: google || !!tenant?.calendarToken || icloud,
    /** Localização do aparelho ligada (previsão do tempo do bom dia). */
    locationOn: tenant?.locationSource === "device",
    pendencias: countPendencias(pendencias),
    /** Chamados com novidade: número no item "Ajuda e suporte" do menu do avatar (desktop). */
    supportUnread,
    /** Profissionais ativas agora: com 2 ou mais o menu mostra Gestão e o selo Admin (`navFor`). */
    activePros: actives?.n ?? 0,
    /** Profissional com a chave de criar pacotes e promoções: Planos entra no menu dela. */
    ownsOffers,
    // Só o booleano vai para o cliente; a lista de ids fica no servidor
    isAdmin: isPlatformAdmin(userId),
    /** Casca do Duet nesta conta (topo, barra, menu e conversa). */
    duet: duetEnabled(userId),
  };
});

export type MenuData = Awaited<ReturnType<typeof getMenuData>>;
