import { and, eq, gt, isNotNull, isNull, lt, notInArray, or, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, blocks, googleEventLinks } from "@/db/schema";
import type { CalendarReader } from "./calendar";

/** Linhas por INSERT: longe do limite de parâmetros do Postgres (65535). */
const UPSERT_CHUNK = 500;

/**
 * Traz os eventos do Google Agenda da profissional na janela [from, to) como horário ocupado
 * (blocks.source = 'google', na agenda dela).
 * - evento antigo sem profissional (importado antes da equipe) é adotado por quem o importa
 * - a limpeza do que sumiu só mexe nos blocos dela e nos antigos sem profissional
 * - eventos que o próprio app criou (appointments.google_event_id e google_event_links) não voltam: já são atendimentos
 * - o que sumiu ou mudou no Google é atualizado/removido aqui (a janela inteira é refeita)
 * Lança se o Google falhar: nada é apagado sem a lista completa.
 */
export async function importGoogleEvents(
  tx: Tx,
  tenantId: string,
  professionalId: string,
  reader: CalendarReader,
  from: Date,
  to: Date,
) {
  const fetched = await reader.listEvents(from, to);
  const own = new Set(
    [
      ...(await tx
        .select({ id: appointments.googleEventId })
        .from(appointments)
        .where(isNotNull(appointments.googleEventId))),
      // calendário do salão: a cópia na agenda da dona (e de quem mais recebeu) também é do app (0081)
      ...(await tx.select({ id: googleEventLinks.eventId }).from(googleEventLinks)),
    ]
      .map((r) => r.id)
      .filter((x): x is string => !!x),
  );
  const events = fetched.filter((e) => !own.has(e.id));
  // um INSERT por lote (não um por evento), como no iCloud
  const byId = new Map(events.map((e) => [e.id, e])); // o mesmo id duas vezes quebraria o ON CONFLICT do lote
  const values = [...byId.values()].map((e) => ({
    tenantId,
    professionalId,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    reason: e.title,
    source: "google" as const,
    googleEventId: e.id,
  }));
  for (let i = 0; i < values.length; i += UPSERT_CHUNK) {
    await tx
      .insert(blocks)
      .values(values.slice(i, i + UPSERT_CHUNK))
      .onConflictDoUpdate({
        target: [blocks.tenantId, blocks.googleEventId],
        targetWhere: isNotNull(blocks.googleEventId),
        set: {
          startsAt: sql`excluded.starts_at`,
          endsAt: sql`excluded.ends_at`,
          reason: sql`excluded.reason`,
          professionalId: sql`coalesce(${blocks.professionalId}, excluded.professional_id)`,
        },
      });
  }
  const keep = events.map((e) => e.id);
  await tx
    .delete(blocks)
    .where(
      and(
        eq(blocks.source, "google"),
        or(eq(blocks.professionalId, professionalId), isNull(blocks.professionalId)),
        lt(blocks.startsAt, to),
        gt(blocks.endsAt, from),
        keep.length ? notInArray(blocks.googleEventId, keep) : undefined,
      ),
    );
  return events.length;
}
