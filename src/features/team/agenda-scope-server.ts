import "server-only";
import { cookies } from "next/headers";
import { withTenant } from "@/db/client";
import { getHours } from "@/features/hours/core";
import { AGENDA_FILTER_COOKIE, agendaScope, type AgendaScope } from "./agenda-scope";
import { proColor } from "./colors";
import { listProfessionals } from "./core";
import type { Actor } from "./permissions";

/** Escopo da agenda do login atual: profissionais ativas do salão + filtro guardado no cookie. */
export async function loadAgendaScope(actor: Actor & { tenantId: string }): Promise<AgendaScope> {
  const requested = (await cookies()).get(AGENDA_FILTER_COOKIE)?.value;
  const all = await withTenant(actor.tenantId, (tx) => listProfessionals(tx));
  const active = all.filter((p) => p.active).map((p, i) => ({ id: p.id, label: p.name, color: proColor(p.color, i) }));
  return agendaScope(actor, active, requested);
}

/**
 * O escopo com o expediente de cada opção (`choices[].week`): a grade em "Todas" avisa "fora do expediente" só
 * quando fica fora do de todas, e o agendar avisa pelo expediente de quem atende. Sem opções: nada a carregar.
 */
export async function withWeeks(tenantId: string, scope: AgendaScope): Promise<AgendaScope> {
  if (!scope.choices.length) return scope;
  const choices = await withTenant(tenantId, async (tx) => {
    const out = [];
    for (const c of scope.choices) out.push({ ...c, week: await getHours(tx, c.id) });
    return out;
  });
  return { ...scope, choices };
}
