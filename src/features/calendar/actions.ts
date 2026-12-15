"use server";

import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { ownAgendaId } from "@/features/team/permissions";
import { loadYearDays, type YearDays } from "./data";
import { isYearStr } from "./grid";

/** Ano pedido pelo calendário ao deslizar ou abrir outro ano (o ano atual já vem com a página). */
export async function calendarYear(year: string): Promise<ActionResult<YearDays>> {
  const me = await requireTenant();
  if (!isYearStr(year)) return fail("VALIDATION");
  try {
    // Profissional: só os atendimentos dela (mês e mini mês do Painel)
    return ok(await withTenant(me.tenantId, (tx) => loadYearDays(tx, year, ownAgendaId(me))));
  } catch {
    return fail("UNKNOWN");
  }
}
