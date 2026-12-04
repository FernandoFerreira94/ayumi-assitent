import { cache } from "react";
import { count, eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { professionals, tenants } from "@/db/schema";
import { isPlatformAdmin } from "@/features/admin/access";
import { countPendencias } from "@/features/appointments/pendencias";
import { shellStatus } from "@/features/shell/status";
import { ownAgendaId } from "@/features/team/permissions";
import { unreadSupportReplies } from "@/features/support/core";
import { requireTenant } from "@/lib/tenant";

/** Dados do menu do avatar (celular) e do menu lateral (tablet/desktop). `cache`: uma consulta por pedido. */
export const getMenuData = cache(async () => {
  const me = await requireTenant();
  const { tenantId, userId, userName, userEmail, professionalId, role } = me;
  const [{ whatsapp, pendencias }, [tenant], supportUnread, [actives]] = await Promise.all([
    shellStatus(tenantId, professionalId, ownAgendaId(me)),
    getDb().select({ name: tenants.name, ownerName: tenants.ownerName }).from(tenants).where(eq(tenants.id, tenantId)),
    withTenant(tenantId, unreadSupportReplies),
    withTenant(tenantId, (tx) => tx.select({ n: count() }).from(professionals).where(eq(professionals.active, true))),
  ]);
  return {
    role,
    userName: tenant?.ownerName || userName,
    userEmail,
    studioName: tenant?.name ?? null,
    whatsapp,
    pendencias: countPendencias(pendencias),
    /** Respostas do suporte ainda não lidas: número no item "Ajuda e suporte" do menu do avatar (desktop). */
    supportUnread,
    /** Profissionais ativas agora: com 2 ou mais o menu mostra Gestão e o selo Admin (`navFor`). */
    activePros: actives?.n ?? 0,
    // Só o booleano vai para o cliente; a lista de ids fica no servidor
    isAdmin: isPlatformAdmin(userId),
  };
});

export type MenuData = Awaited<ReturnType<typeof getMenuData>>;
