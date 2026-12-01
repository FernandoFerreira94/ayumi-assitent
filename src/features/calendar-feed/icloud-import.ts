import { and, eq, gt, isNotNull, isNull, lt, ne, notInArray, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, blocks } from "@/db/schema";
import type { IcloudEvent } from "./icloud";

/** Linhas por INSERT: longe do limite de parâmetros do Postgres (65535). */
const UPSERT_CHUNK = 500;

/**
 * Grava os eventos do iCloud da janela [from, to) como horário ocupado (blocks.source = 'icloud', só leitura).
 * - mesmo começo e fim de um atendimento do app ou de um evento do Google já importado: não duplica
 * - o que sumiu do iPhone na janela é apagado (a janela inteira é refeita); o que mudou é atualizado
 * - evento que já virou atendimento (converted_at) continua escondido
 * - cada calendário (`calendarId`) só apaga os seus; null = eventos de antes da 0061, sem calendário
 */
export async function importIcloudEvents(
  tx: Tx,
  tenantId: string,
  calendarId: string | null,
  fetched: IcloudEvent[],
  from: Date,
  to: Date,
) {
  const [appts, google] = await Promise.all([
    tx
      .select({ s: appointments.startsAt, e: appointments.endsAt })
      .from(appointments)
      .where(and(ne(appointments.status, "cancelled"), lt(appointments.startsAt, to), gt(appointments.endsAt, from))),
    tx
      .select({ s: blocks.startsAt, e: blocks.endsAt })
      .from(blocks)
      .where(and(eq(blocks.source, "google"), lt(blocks.startsAt, to), gt(blocks.endsAt, from))),
  ]);
  const taken = new Set([...appts, ...google].map((r) => `${r.s.getTime()}|${r.e.getTime()}`));
  const events = fetched.filter((e) => !taken.has(`${e.startsAt.getTime()}|${e.endsAt.getTime()}`));

  // um INSERT por lote (não um por evento): 100 eventos eram 100 idas ao banco em cada abertura da agenda
  const byUid = new Map(events.map((e) => [e.uid, e])); // o mesmo uid duas vezes quebraria o ON CONFLICT do lote
  const values = [...byUid.values()].map((e) => ({
    tenantId,
    startsAt: e.startsAt,
    endsAt: e.endsAt,
    reason: e.title,
    source: "icloud" as const,
    externalUid: e.uid,
    icloudCalendarId: calendarId,
  }));
  for (let i = 0; i < values.length; i += UPSERT_CHUNK) {
    await tx
      .insert(blocks)
      .values(values.slice(i, i + UPSERT_CHUNK))
      .onConflictDoUpdate({
        target: [blocks.tenantId, blocks.externalUid],
        targetWhere: isNotNull(blocks.externalUid),
        set: {
          startsAt: sql`excluded.starts_at`,
          endsAt: sql`excluded.ends_at`,
          reason: sql`excluded.reason`,
          icloudCalendarId: sql`excluded.icloud_calendar_id`,
        },
      });
  }
  const keep = events.map((e) => e.uid);
  await tx
    .delete(blocks)
    .where(
      and(
        eq(blocks.source, "icloud"),
        calendarId ? eq(blocks.icloudCalendarId, calendarId) : isNull(blocks.icloudCalendarId),
        isNull(blocks.convertedAt),
        lt(blocks.startsAt, to),
        gt(blocks.endsAt, from),
        keep.length ? notInArray(blocks.externalUid, keep) : undefined,
      ),
    );
  return events.length;
}

/** Desligou o calendário do iPhone: some tudo o que veio de lá (o que virou atendimento continua atendimento). */
export const clearIcloudEvents = (tx: Tx) => tx.delete(blocks).where(eq(blocks.source, "icloud"));

/** Eventos antigos (de antes da 0061) que ficaram sem calendário e não viraram atendimento: saem da agenda. */
export const clearOrphanIcloudEvents = (tx: Tx) =>
  tx
    .delete(blocks)
    .where(and(eq(blocks.source, "icloud"), isNull(blocks.icloudCalendarId), isNull(blocks.convertedAt)));
