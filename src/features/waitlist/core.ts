import { and, asc, desc, eq, gt, inArray, ne, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { clients, services, waitlistEntries, waitlistOffers } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import type { OfferStage } from "./answer-rules";
import { preferenceText, WAITLIST_DAYS, type Shift } from "./rules";

export type EntryOffer = { stage: OfferStage; at: Date };

export type WaitlistInput = {
  clientId: string;
  serviceIds: string[];
  weekdays: number[];
  shifts: Shift[];
  source: "owner" | "public";
};

export type WaitlistEntry = {
  id: string;
  clientId: string;
  serviceIds: string[];
  weekdays: number[];
  shifts: Shift[];
  source: "owner" | "public";
  expiresAt: Date;
  createdAt: Date;
};

const unique = <T>(list: T[]) => [...new Set(list)];

/**
 * Põe a cliente na lista. Os serviços entram ordenados e sem repetição: é isso que faz o UNIQUE parcial
 * tratar "mesma cliente, mesmo conjunto de serviços" como a mesma entrada, qualquer que seja a ordem em que vieram.
 */
export async function addToWaitlist(
  tx: Tx,
  tenantId: string,
  input: WaitlistInput,
  now: Date,
): Promise<ActionResult<{ id: string }>> {
  const serviceIds = unique(input.serviceIds).sort();
  if (serviceIds.length === 0) return fail("VALIDATION", "serviceIds");
  // RLS esconde cliente de outro estabelecimento: sem esta checagem o erro seria a FK no INSERT, e a dona veria "erro desconhecido"
  const [client] = await tx.select({ id: clients.id }).from(clients).where(eq(clients.id, input.clientId));
  if (!client) return fail("NOT_FOUND", "clientId");
  const found = await tx.select({ id: services.id }).from(services).where(inArray(services.id, serviceIds));
  if (found.length !== serviceIds.length) return fail("NOT_FOUND", "serviceIds");

  const [row] = await tx
    .insert(waitlistEntries)
    .values({
      tenantId,
      clientId: input.clientId,
      serviceIds,
      weekdays: unique(input.weekdays).sort((a, b) => a - b),
      shifts: unique(input.shifts),
      source: input.source,
      expiresAt: new Date(now.getTime() + WAITLIST_DAYS * 86_400_000),
    })
    // Índice único parcial (cliente, serviços) enquanto "waiting": repetir não duplica
    .onConflictDoNothing()
    .returning({ id: waitlistEntries.id });
  return row ? ok({ id: row.id }) : fail("WAITLIST_DUPLICATE");
}

/** Quem está esperando e ainda não venceu, as mais antigas primeiro (quem pediu antes é chamado antes). */
export async function listWaitlist(tx: Tx, now: Date): Promise<WaitlistEntry[]> {
  const rows = await tx
    .select()
    .from(waitlistEntries)
    .where(and(eq(waitlistEntries.status, "waiting"), gt(waitlistEntries.expiresAt, now)))
    .orderBy(asc(waitlistEntries.createdAt));
  return rows.map((r) => ({
    id: r.id,
    clientId: r.clientId,
    serviceIds: r.serviceIds,
    weekdays: r.weekdays,
    shifts: r.shifts as Shift[],
    source: r.source,
    expiresAt: r.expiresAt,
    createdAt: r.createdAt,
  }));
}

/** Tira da lista (só quem ainda espera). Devolve se alguma entrada mudou. */
export async function removeFromWaitlist(tx: Tx, id: string): Promise<boolean> {
  const rows = await tx
    .update(waitlistEntries)
    .set({ status: "removed" })
    .where(and(eq(waitlistEntries.id, id), eq(waitlistEntries.status, "waiting")))
    .returning({ id: waitlistEntries.id });
  return rows.length > 0;
}

/** A cliente foi agendada: a entrada sai da fila e guarda o atendimento. */
export async function markBooked(
  tx: Tx,
  entryId: string,
  clientId: string,
  appointmentId: string,
): Promise<boolean> {
  // A cliente precisa bater: se a dona trocou a cliente na folha, quem pediu continua na fila.
  const rows = await tx
    .update(waitlistEntries)
    .set({ status: "booked", appointmentId })
    .where(
      and(
        eq(waitlistEntries.id, entryId),
        eq(waitlistEntries.clientId, clientId),
        eq(waitlistEntries.status, "waiting"),
      ),
    )
    .returning({ id: waitlistEntries.id });
  return rows.length > 0;
}

/**
 * A cliente marcou sozinha (link público): as entradas dela que esperavam esse serviço saem da fila, como quando a dona
 * agenda pela lista. Devolve quantas fecharam.
 */
export async function markBookedForService(
  tx: Tx,
  clientId: string,
  serviceId: string,
  appointmentId: string,
): Promise<number> {
  const rows = await tx
    .select({ id: waitlistEntries.id })
    .from(waitlistEntries)
    .where(
      and(
        eq(waitlistEntries.clientId, clientId),
        eq(waitlistEntries.status, "waiting"),
        sql`${serviceId}::uuid = any(${waitlistEntries.serviceIds})`,
      ),
    );
  let n = 0;
  for (const r of rows) if (await markBooked(tx, r.id, clientId, appointmentId)) n++;
  return n;
}

/** Entradas em espera de uma cliente, com o nome dos serviços (ficha da cliente). */
export async function clientWaitlist(
  tx: Tx,
  clientId: string,
  now: Date,
): Promise<{ id: string; services: string; weekdays: number[]; shifts: string[]; offer: EntryOffer | null }[]> {
  const rows = await tx
    .select()
    .from(waitlistEntries)
    .where(
      and(eq(waitlistEntries.clientId, clientId), eq(waitlistEntries.status, "waiting"), gt(waitlistEntries.expiresAt, now)),
    )
    .orderBy(asc(waitlistEntries.createdAt));
  if (rows.length === 0) return [];
  const names = await tx
    .select({ id: services.id, name: services.name })
    .from(services)
    .where(inArray(services.id, [...new Set(rows.flatMap((r) => r.serviceIds))]));
  const nameOf = new Map(names.map((s) => [s.id, s.name]));
  const offers = await latestOffers(tx, rows.map((r) => r.id));
  return rows.map((r) => ({
    id: r.id,
    services: r.serviceIds.map((id) => nameOf.get(id) ?? "Serviço").join(" + "),
    weekdays: r.weekdays,
    shifts: r.shifts,
    offer: offers.get(r.id) ?? null,
  }));
}

/** Oferta mais recente de cada entrada, sem contar o aviso antigo ('notified'); `at` é quando a pergunta saiu. */
async function latestOffers(tx: Tx, entryIds: string[]): Promise<Map<string, EntryOffer>> {
  const out = new Map<string, EntryOffer>();
  if (entryIds.length === 0) return out;
  const rows = await tx
    .select()
    .from(waitlistOffers)
    .where(and(inArray(waitlistOffers.entryId, entryIds), ne(waitlistOffers.stage, "notified")))
    .orderBy(sql`${waitlistOffers.questionAt} desc nulls last`, desc(waitlistOffers.notifiedAt));
  for (const r of rows) if (!out.has(r.entryId)) out.set(r.entryId, { stage: r.stage, at: r.questionAt ?? r.notifiedAt });
  return out;
}

export type QueueItem = {
  id: string;
  clientId: string;
  clientName: string;
  services: string;
  preference: string;
  source: "owner" | "public";
  createdAt: Date;
  offer: EntryOffer | null;
};

/** A fila inteira (em espera e não vencida), quem pediu antes primeiro, com a situação da oferta de cada uma. */
export async function listQueue(tx: Tx, now: Date): Promise<QueueItem[]> {
  const rows = await tx
    .select({ e: waitlistEntries, clientName: clients.name })
    .from(waitlistEntries)
    .innerJoin(clients, eq(clients.id, waitlistEntries.clientId))
    .where(and(eq(waitlistEntries.status, "waiting"), gt(waitlistEntries.expiresAt, now)))
    .orderBy(asc(waitlistEntries.createdAt));
  if (rows.length === 0) return [];
  const names = await tx
    .select({ id: services.id, name: services.name })
    .from(services)
    .where(inArray(services.id, [...new Set(rows.flatMap((r) => r.e.serviceIds))]));
  const nameOf = new Map(names.map((s) => [s.id, s.name]));
  const offers = await latestOffers(tx, rows.map((r) => r.e.id));
  return rows.map(({ e, clientName }) => ({
    id: e.id,
    clientId: e.clientId,
    clientName,
    services: e.serviceIds.map((id) => nameOf.get(id) ?? "Serviço").join(" + "),
    preference: preferenceText(e.weekdays, e.shifts),
    source: e.source,
    createdAt: e.createdAt,
    offer: offers.get(e.id) ?? null,
  }));
}
