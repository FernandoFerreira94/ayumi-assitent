"use server";

import { withTenant } from "@/db/client";
import { listPendencias } from "@/features/appointments/pendencias";
import { duetEnabled } from "@/features/duet/flag";
import { fecharAvisos, pendenciaAvisos, type Aviso } from "@/features/notifications/core";
import { loadAvisos } from "@/features/notifications/load";
import { canAs, ownAgendaId } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { chaveDe, type Novidade } from "./linha";

const MAX = 30;
/** Mais que isto para fechar vira um cartão só, que leva às Pendências. */
const FECHAR_SOLTOS = 3;

/** O que aconteceu no salão: os avisos do sino mais os atendimentos que passaram e ninguém fechou. Só lê. */
export async function carregarNovidades(): Promise<ActionResult<{ dono: string; itens: Novidade[] }>> {
  const me = await requireTenant();
  if (!duetEnabled(me.userId)) return fail("FORBIDDEN");
  const now = new Date();
  try {
    const [avisos, passados] = await Promise.all([
      loadAvisos(me, now),
      canAs(me, "agenda.edit", me.professionalId) ? withTenant(me.tenantId, async (tx) => (await listPendencias(tx, now, [], ownAgendaId(me))).toClose) : [],
    ]);
    const fechar: Aviso[] =
      passados.length > FECHAR_SOLTOS
        ? pendenciaAvisos({ toClose: passados.length, toConfirm: 0, unsynced: 0, toReschedule: 0 }).map((a) => ({ ...a, at: passados.at(-1)!.endsAt.toISOString() }))
        : fecharAvisos(passados, now);
    const itens = [...avisos, ...fechar]
      .map((aviso) => ({ chave: chaveDe(aviso), aviso, em: aviso.at }))
      .sort((a, b) => (a.em ?? "9").localeCompare(b.em ?? "9"))
      .slice(-MAX);
    return ok({ dono: `${me.tenantId}:${me.userId}`, itens });
  } catch {
    return fail("UNKNOWN");
  }
}
