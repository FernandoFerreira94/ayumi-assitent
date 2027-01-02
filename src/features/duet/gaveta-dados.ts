"use server";

import { withTenant } from "@/db/client";
import { listDay } from "@/features/appointments/core";
import { listPendencias, type Pendencias } from "@/features/appointments/pendencias";
import type { Pro } from "@/features/appointments/PendenciasLista";
import { loadDrawer, type DrawerData } from "@/features/dashboard/drawer";
import { connectedProfessionalIds } from "@/features/google/server";
import { loadAgendaScope } from "@/features/team/agenda-scope-server";
import { listProfessionals } from "@/features/team/core";
import { canSeeMoney } from "@/features/team/access";
import { ownAgendaId } from "@/features/team/permissions";
import { dayRange, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";

export type DadosDaGaveta = { pendencias: { p: Pendencias; pros: Pro[]; porProfissional: boolean }; proximos: DrawerData };

/**
 * O que a aba laranja mostra, buscado só quando ela abre: as pendências e os próximos de hoje. Devolve dados, não a tela
 * pronta: o Next só acha os componentes que a página atual já usa.
 */
export async function carregarGaveta(): Promise<ActionResult<DadosDaGaveta>> {
  const me = await requireTenant();
  const own = ownAgendaId(me);
  try {
    const [google, scope] = await Promise.all([connectedProfessionalIds(me.tenantId), loadAgendaScope(me)]);
    const now = new Date();
    const date = todayStr(now);
    return await withTenant(me.tenantId, async (tx) => {
      const p = await listPendencias(tx, now, google, own);
      const pros = (await listProfessionals(tx)).map(({ id, name, color, active }) => ({ id, name, color, active }));
      const rows = await listDay(tx, dayRange(date), scope.filterId);
      const proximos = await loadDrawer(tx, { rows, date, now, scope, professionalId: own, seeMoney: canSeeMoney(me.role) });
      return ok({ pendencias: { p, pros, porProfissional: !own }, proximos });
    });
  } catch {
    return fail("UNKNOWN");
  }
}
