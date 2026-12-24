import "server-only";
import { and, asc, eq, gt, gte, isNull, lt, ne, or, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { appointments, blocks, clients, professionals, services } from "@/db/schema";
import { serviceLabel } from "@/features/appointments/core";
import { buildIcs, eventTitle, type FeedEvent } from "./ics";
import { getFeatures } from "@/features/salon/features";

const DAY = 86_400_000;
/** Janela do link: o passado recente (consulta) e o futuro que a agenda costuma ter. */
export const FEED_WINDOW = { pastDays: 30, futureDays: 180 } as const;

/** Dona do link do feed: a profissional (e o salão dela) cujo hash bate. */
export type FeedOwner = { id: string; tenantId: string; tenantName: string; hideNames: boolean };

/**
 * Profissional dona do hash. Roda sem estúdio ativo (o link é anônimo) e `professionals` tem FORCE RLS, então a
 * leitura passa por `feed_owner_by_token_hash` (SECURITY DEFINER, só as colunas do feed).
 */
export async function professionalByTokenHash(hash: string): Promise<FeedOwner | null> {
  const rows = await getDb().execute<{ id: string; tenant_id: string; tenant_name: string; hide_names: boolean }>(
    sql`select * from feed_owner_by_token_hash(${hash})`,
  );
  const r = rows[0];
  return r ? { id: r.id, tenantId: r.tenant_id, tenantName: r.tenant_name, hideNames: r.hide_names } : null;
}

/**
 * Marca que o calendário leu o link (o iPhone assinou). Grava no máximo a cada 10 min para não escrever
 * a cada atualização do iPhone. Nunca derruba o feed. O salão vem de `professionalByTokenHash`.
 */
export async function markCalendarFetched(owner: Pick<FeedOwner, "id" | "tenantId">) {
  await withTenant(owner.tenantId, (tx) =>
    tx
      .update(professionals)
      .set({ calendarFetchedAt: sql`now()` })
      .where(
        and(
          eq(professionals.id, owner.id),
          or(
            isNull(professionals.calendarFetchedAt),
            lt(professionals.calendarFetchedAt, sql`now() - interval '10 minutes'`),
          ),
        ),
      ),
  );
}

/** Estado do link do iPhone da profissional em Ajustes > Calendários (nunca o link nem o hash). */
export async function calendarSettings(tenantId: string, professionalId: string) {
  const [p] = await withTenant(tenantId, (tx) =>
    tx
      .select({
        feedOn: professionals.calendarTokenHash,
        hideNames: professionals.calendarHideNames,
        fetchedAt: professionals.calendarFetchedAt,
      })
      .from(professionals)
      .where(eq(professionals.id, professionalId)),
  );
  return { feedOn: !!p?.feedOn, hideNames: p?.hideNames ?? false, subscribed: !!p?.feedOn && !!p.fetchedAt };
}

/** A profissional é a da dona do salão (a ligada a ela; sem ligação, a padrão). `memberships` só o dono do banco lê. */
async function isOwnerProfessional(tenantId: string, professionalId: string): Promise<boolean> {
  const rows = await getDb().execute<{ ok: boolean }>(sql`
    select exists (
      select 1 from memberships m
      where m.tenant_id = ${tenantId} and m.role = 'owner'
        and coalesce(m.professional_id, first_professional_of(m.tenant_id)) = ${professionalId}::uuid
    ) as ok`);
  return !!rows[0]?.ok;
}

/** Atendimentos (da profissional, ou do salão todo no link da dona) e bloqueios do app que valem para ela. */
async function feedRows(tx: Tx, ownerId: string, [from, to]: [Date, Date], salonWide: boolean) {
  return {
    appts: await tx
      .select({
        id: appointments.id,
        startsAt: appointments.startsAt,
        endsAt: appointments.endsAt,
        status: appointments.status,
        clientName: clients.name,
        service: serviceLabel,
        professionalId: appointments.professionalId,
      })
      .from(appointments)
      .innerJoin(clients, eq(clients.id, appointments.clientId))
      .innerJoin(services, eq(services.id, appointments.serviceId))
      .where(
        and(
          salonWide ? undefined : eq(appointments.professionalId, ownerId),
          gte(appointments.startsAt, from),
          lt(appointments.startsAt, to),
          ne(appointments.status, "cancelled"),
        ),
      )
      .orderBy(asc(appointments.startsAt)),
    blks: await tx
      .select({ id: blocks.id, startsAt: blocks.startsAt, endsAt: blocks.endsAt, reason: blocks.reason })
      .from(blocks)
      .where(
        and(
          eq(blocks.source, "app"),
          or(isNull(blocks.professionalId), eq(blocks.professionalId, ownerId)),
          // pelo fim: um bloqueio longo (férias) pode ter começado antes da janela e ainda valer
          gt(blocks.endsAt, from),
          lt(blocks.startsAt, to),
        ),
      ),
  };
}

/**
 * ICS da profissional: os agendamentos não cancelados dela e os bloqueios do app que valem para ela (os dela e
 * os do salão todo). Eventos vindos do Google/iCloud ficam de fora. Calendário do salão: com equipe e o recurso
 * ligado (`ownerCalendarAll`), o link da dona traz também os atendimentos das outras, com o nome delas no título.
 */
export async function feedIcs(owner: FeedOwner, now = new Date()) {
  const from = new Date(now.getTime() - FEED_WINDOW.pastDays * DAY);
  const to = new Date(now.getTime() + FEED_WINDOW.futureDays * DAY);
  // `memberships` fica fora da transação do salão (nada pede outra conexão do pool com ela aberta)
  const isOwner = await isOwnerProfessional(owner.tenantId, owner.id);
  const { appts, blks, team } = await withTenant(owner.tenantId, async (tx) => {
    const team = await tx.select({ id: professionals.id, name: professionals.displayName }).from(professionals);
    const salonWide = team.length > 1 && isOwner && (await getFeatures(tx)).ownerCalendarAll;
    return { team, ...(await feedRows(tx, owner.id, [from, to], salonWide)) };
  });
  // Salão com mais de uma profissional: o nome do calendário diz de quem é (senão os links se confundem no iPhone)
  const mine = team.find((t) => t.id === owner.id);
  const calName =
    team.length > 1 && mine ? `Bubbly · ${owner.tenantName} · ${mine.name}` : `Bubbly · ${owner.tenantName}`;
  const nameOf = new Map(team.map((t) => [t.id, t.name]));
  const events: FeedEvent[] = [
    ...appts.map((a) => {
      const title = eventTitle({
        clientName: a.clientName,
        service: a.service,
        status: a.status,
        hideNames: owner.hideNames,
      });
      // Atendimento de outra profissional no link da dona: o nome dela na frente
      const other = a.professionalId !== owner.id ? nameOf.get(a.professionalId) : undefined;
      return { uid: `${a.id}@bubbly`, start: a.startsAt, end: a.endsAt, title: other ? `${other} · ${title}` : title };
    }),
    ...blks.map((b) => ({
      uid: `block-${b.id}@bubbly`,
      start: b.startsAt,
      end: b.endsAt,
      title: b.reason?.trim() ? `Bloqueado · ${b.reason.trim()}` : "Bloqueado",
    })),
  ];
  return buildIcs({ calName, events, now });
}
