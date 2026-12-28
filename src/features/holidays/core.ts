import { and, asc, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { blocks, fixedSlotMisses, ownerNotices, tenants } from "@/db/schema";
import { listClashes, lockTenant } from "@/features/blocks/core";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { daysOffBetween, type DayOff } from "./calendar";

/** Até onde as folgas ficam marcadas: cobre o horário fixo, o link do cliente e a agenda do ano que vem. */
export const HORIZON_DAYS = 400;

export type Place = { city: string | null; state: string | null };

/** A cidade do estabelecimento: a do endereço; sem ele, a da localização do celular (que muda em viagem). */
export function placeOf(t: {
  addressCity: string | null;
  addressState: string | null;
  city: string | null;
  state: string | null;
}): Place {
  return t.addressCity && t.addressState
    ? { city: t.addressCity, state: t.addressState }
    : { city: t.city, state: t.state };
}

async function settings(tx: Tx, tenantId: string) {
  const [t] = await tx
    .select({
      on: tenants.holidaysOff,
      addressCity: tenants.addressCity,
      addressState: tenants.addressState,
      city: tenants.city,
      state: tenants.state,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  return t ? { on: t.on, ...placeOf(t) } : null;
}

function calendarFrom(today: string, place: Place): Map<string, DayOff> {
  const list = daysOffBetween(today, addDays(today, HORIZON_DAYS), place.state, place.city);
  return new Map(list.map((h) => [h.date, h]));
}

/** Folgas de feriado de hoje em diante. */
const upcoming = (tx: Tx, today: string) =>
  tx
    .select({ id: blocks.id, date: blocks.externalUid, name: blocks.reason, openedAt: blocks.convertedAt })
    .from(blocks)
    .where(and(eq(blocks.source, "holiday"), gte(blocks.startsAt, dayRange(today)[0])))
    .orderBy(asc(blocks.startsAt));

/**
 * Deixa as folgas iguais ao calendário do lugar. Feriado já aberto continua aberto; atendimento marcado nunca é
 * mexido; o que passou fica como está.
 */
export async function syncHolidays(tx: Tx, tenantId: string, now = new Date()) {
  await lockTenant(tx, tenantId);
  const result = { added: 0, removed: 0 };
  const t = await settings(tx, tenantId);
  if (!t) return result;
  const today = todayStr(now);
  const calendar = calendarFrom(today, t);
  const rows = await upcoming(tx, today);
  const gone = rows.filter((r) => !calendar.has(r.date!) || (!t.on && !r.openedAt)).map((r) => r.id);
  if (gone.length) {
    await tx.delete(blocks).where(inArray(blocks.id, gone));
    result.removed = gone.length;
  }
  if (!t.on) return result;
  const kept = new Map(rows.filter((r) => !gone.includes(r.id)).map((r) => [r.date!, r]));
  for (const h of calendar.values()) {
    const row = kept.get(h.date);
    if (row) {
      if (row.name !== h.name) await tx.update(blocks).set({ reason: h.name }).where(eq(blocks.id, row.id));
      continue;
    }
    const [startsAt, endsAt] = dayRange(h.date);
    const added = await tx
      .insert(blocks)
      .values({ tenantId, source: "holiday", externalUid: h.date, reason: h.name, startsAt, endsAt })
      .onConflictDoNothing()
      .returning({ id: blocks.id });
    result.added += added.length;
  }
  return result;
}

export async function setHolidaysOff(tx: Tx, tenantId: string, on: boolean, now = new Date()) {
  await tx.update(tenants).set({ holidaysOff: on }).where(eq(tenants.id, tenantId));
  await syncHolidays(tx, tenantId, now);
}

/** Abre um feriado para atendimento (ou devolve a folga). Só o de hoje em diante. */
export async function setHolidayOpen(
  tx: Tx,
  tenantId: string,
  date: string,
  open: boolean,
  now = new Date(),
): Promise<ActionResult> {
  await lockTenant(tx, tenantId);
  const rows = await tx
    .update(blocks)
    .set({ convertedAt: open ? sql`coalesce(${blocks.convertedAt}, now())` : null })
    .where(
      and(
        eq(blocks.source, "holiday"),
        eq(blocks.externalUid, date),
        gte(blocks.startsAt, dayRange(todayStr(now))[0]),
      ),
    )
    .returning({ id: blocks.id });
  if (!rows.length) return fail("NOT_FOUND");
  // O robô do horário fixo tinha desistido do dia por estar bloqueado: tenta de novo na próxima rodada
  if (open)
    await tx.delete(fixedSlotMisses).where(and(eq(fixedSlotMisses.onDate, date), eq(fixedSlotMisses.reason, "blocked")));
  return ok();
}

export type HolidayRow = { date: string; name: string; scope: DayOff["scope"]; open: boolean; clients: number };

/** As folgas de hoje em diante, com quantos clientes já estão marcados em cada uma. */
export async function listHolidays(tx: Tx, now = new Date()): Promise<HolidayRow[]> {
  const today = todayStr(now);
  const rows = await upcoming(tx, today);
  const [t] = await tx
    .select({
      addressCity: tenants.addressCity,
      addressState: tenants.addressState,
      city: tenants.city,
      state: tenants.state,
    })
    .from(tenants)
    .where(sql`${tenants.id} = nullif(current_setting('app.tenant_id', true), '')::uuid`);
  const calendar = calendarFrom(today, t ? placeOf(t) : { city: null, state: null });
  const out: HolidayRow[] = [];
  for (const r of rows) {
    const date = r.date!;
    const clients = await listClashes(tx, { date, endDate: date }, null, now);
    out.push({
      date,
      name: r.name ?? "Feriado",
      scope: calendar.get(date)?.scope ?? "nacional",
      open: !!r.openedAt,
      clients: clients.length,
    });
  }
  return out;
}

/** O que o diálogo do aviso precisa saber do feriado perguntado. */
export type HolidayAskInfo = { date: string; name: string; clients: number; state: "off" | "open" | "past" };

export async function holidayAskInfo(tx: Tx, date: string, now = new Date()): Promise<HolidayAskInfo> {
  const [row] = await tx
    .select({ name: blocks.reason, openedAt: blocks.convertedAt })
    .from(blocks)
    .where(and(eq(blocks.source, "holiday"), eq(blocks.externalUid, date)));
  const clients = (await listClashes(tx, { date, endDate: date }, null, now)).length;
  // Sem a linha, a opção foi desligada ou a cidade mudou: o dia está aberto
  const state = date < todayStr(now) ? "past" : !row || row.openedAt ? "open" : "off";
  return { date, name: row?.name ?? "Feriado", clients, state };
}

/** Sino: perguntas sem resposta, de feriado que ainda não chegou e continua como folga. */
export function pendingAsks(tx: Tx, now = new Date()) {
  return tx
    .select({ noticeId: ownerNotices.id, date: ownerNotices.day })
    .from(ownerNotices)
    .innerJoin(
      blocks,
      and(eq(blocks.source, "holiday"), eq(blocks.externalUid, sql`${ownerNotices.day}::text`), isNull(blocks.convertedAt)),
    )
    .where(and(eq(ownerNotices.kind, "holiday_off"), isNull(ownerNotices.answeredAt), gt(ownerNotices.day, todayStr(now))))
    .orderBy(asc(ownerNotices.day));
}
