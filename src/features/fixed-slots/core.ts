import { and, asc, eq, gt, gte, inArray, isNull, sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import {
  appointments,
  appointmentServices,
  clientLedger,
  clientPackages,
  clients,
  fixedSlotMisses,
  fixedSlots,
  services,
  tenants,
} from "@/db/schema";
import { insertAppointment, setStatus, type BookingInput } from "@/features/appointments/core";
import { listBlocks, lockTenant } from "@/features/blocks/core";
import { getHours } from "@/features/hours/core";
import { freeSlots, weekdayOf, type Busy } from "@/features/hours/slots";
import { holidaysBetween } from "@/features/owner-notices/holidays";
import { pickSession, reserveSession } from "@/features/wallet/packages";
import { totalWithSession } from "@/features/wallet/session-use";
import { addDays, dayRange, toInstant, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { checkDate, nextDates, WINDOW_DAYS, type DateCheck, type FixedRule } from "./rules";

/**
 * Horário fixo e "Agendar todas" no banco. Sempre dentro de `withTenant` (RLS). Quem marca é o `insertAppointment`
 * de sempre (trava, pacote, conflito, bloqueio); aqui só se decide as datas e o que fazer quando uma não dá.
 */

type MissReason = "busy" | "blocked" | "closed";
type Filled = { created: string[]; missed: { date: string; reason: MissReason }[] };
type Slot = typeof fixedSlots.$inferSelect;

/** Dias depois do pedido em que se procura o mesmo horário quando o dia inteiro não serve. */
const NEXT_DAY_SEARCH = 14;
const SUGGESTIONS = 3;

class Failed extends Error {
  constructor(readonly result: Extract<ActionResult, { ok: false }>) {
    super(`horário fixo: ${result.code}${result.field ? ` (${result.field})` : ""}`);
  }
}
const stop = (result: ActionResult<unknown>) => {
  if (!result.ok) throw new Failed(result);
};

/** Roda `fn` num savepoint: qualquer `Failed` desfaz tudo o que ela gravou e volta como resultado. */
async function atomic<T>(tx: Tx, fn: (sp: Tx) => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await tx.transaction(fn));
  } catch (e) {
    if (e instanceof Failed) return e.result;
    throw e;
  }
}

/** Serviços pedidos, todos ativos; null se algum não serve para agendar. */
async function bookable(tx: Tx, serviceIds: string[]) {
  const ids = [...new Set(serviceIds)];
  if (!ids.length || ids.length > 5) return null;
  const rows = await tx.select().from(services).where(inArray(services.id, ids));
  if (rows.length !== ids.length || rows.some((s) => !s.active || !s.bookable)) return null;
  return {
    durationMin: rows.reduce((m, s) => m + s.durationMin, 0),
    bufferMin: Math.max(...rows.map((s) => s.bufferMin)),
  };
}

/**
 * O que ocupa a agenda de `from` a `to` e os feriados do salão. O início de cada ocupado é puxado pelo intervalo
 * do serviço pedido: assim "livre" aqui é o mesmo "livre" que a trava do banco aceita.
 */
async function loadAgenda(tx: Tx, from: string, to: string, bufferMin: number, ignoreSlotId?: string) {
  const [start] = dayRange(from);
  const [, end] = dayRange(to);
  const appts = await tx
    .select({ startsAt: appointments.startsAt, endsAt: appointments.blockedUntil })
    .from(appointments)
    .where(
      and(
        sql`${appointments.status} <> 'cancelled'`,
        // Mudando o horário fixo, a série atual vai ser cancelada: não conta como ocupada
        ignoreSlotId ? sql`${appointments.fixedSlotId} is distinct from ${ignoreSlotId}` : undefined,
        sql`tstzrange(${appointments.startsAt}, ${appointments.blockedUntil}) && tstzrange(${start.toISOString()}::timestamptz, ${end.toISOString()}::timestamptz)`,
      ),
    );
  const blks = await listBlocks(tx, [start, end]);
  const [salon] = await tx
    .select({ state: tenants.state, city: tenants.city })
    .from(tenants)
    .where(sql`${tenants.id} = nullif(current_setting('app.tenant_id', true), '')::uuid`);
  const early = (b: Busy) => ({ startsAt: new Date(b.startsAt.getTime() - bufferMin * 60_000), endsAt: b.endsAt });
  return {
    week: await getHours(tx),
    busy: appts.map(early),
    blocks: blks.map(early),
    holidays: holidaysBetween(from, to, salon?.state, salon?.city)
      .filter((h) => h.holiday)
      .map((h) => h.date),
  };
}

type Agenda = Awaited<ReturnType<typeof loadAgenda>>;

const checkOn = (agenda: Agenda, date: string, time: string, durationMin: number) =>
  checkDate({ date, time, durationMin, day: agenda.week[weekdayOf(date)] ?? null, ...agenda });

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));

/** Até 3 horários livres do mesmo dia, do mais perto ao mais longe; sem nenhum, o mesmo horário no próximo dia. */
function suggest(agenda: Agenda, date: string, time: string, durationMin: number): string[] {
  const near = freeSlots({
    date,
    day: agenda.week[weekdayOf(date)] ?? null,
    durationMin,
    busy: [...agenda.busy, ...agenda.blocks],
    notBefore: new Date(),
  })
    .sort((a, b) => Math.abs(minutes(a) - minutes(time)) - Math.abs(minutes(b) - minutes(time)) || minutes(b) - minutes(a))
    .slice(0, SUGGESTIONS);
  if (near.length) return near;
  for (let i = 1; i <= NEXT_DAY_SEARCH; i++) {
    const next = addDays(date, i);
    const check = checkOn(agenda, next, time, durationMin);
    if (check === "free" || check === "holiday") return [`${next} ${time}`];
  }
  return [];
}

export async function previewDates(
  tx: Tx,
  input: { clientId: string; serviceIds: string[]; dates: { date: string; time: string }[]; slotId?: string },
): Promise<{ date: string; time: string; check: DateCheck; suggestions: string[] }[]> {
  const svc = await bookable(tx, input.serviceIds);
  if (!svc || !input.dates.length) return [];
  const days = input.dates.map((d) => d.date).sort();
  const agenda = await loadAgenda(tx, days[0]!, addDays(days.at(-1)!, NEXT_DAY_SEARCH), svc.bufferMin, input.slotId);
  return input.dates.map(({ date, time }) => {
    const check = checkOn(agenda, date, time, svc.durationMin);
    return {
      date,
      time,
      check,
      suggestions: check === "free" || check === "holiday" ? [] : suggest(agenda, date, time, svc.durationMin),
    };
  });
}

export async function bookAll(
  tx: Tx,
  tenantId: string,
  input: {
    clientId: string;
    clientPackageId: string;
    serviceIds: string[];
    items: { date: string; time: string }[];
    createdBy: string | null;
  },
): Promise<ActionResult<{ ids: string[] }>> {
  return atomic(tx, async (sp) => {
    const ids: string[] = [];
    for (const [i, item] of input.items.entries()) {
      const r = await insertAppointment(sp, tenantId, {
        clientId: input.clientId,
        serviceIds: input.serviceIds,
        date: item.date,
        time: item.time,
        packageId: input.clientPackageId,
        usePackage: true,
        createdBy: input.createdBy,
      });
      if (!r.ok) throw new Failed({ ok: false, code: r.code, field: `items.${i}` });
      ids.push(r.data.id);
    }
    return { ids };
  });
}

const ruleOf = (slot: Slot): FixedRule => ({
  weekday: slot.weekday,
  time: slot.time,
  everyWeeks: slot.everyWeeks,
  startsOn: slot.startsOn,
});

/** Marca um horário da série: com a sessão do pacote se ainda há uma para o dia; senão, a pagar. Sem sinal. */
async function bookOccurrence(
  tx: Tx,
  tenantId: string,
  slot: Slot,
  at: { date: string; time: string; fixedDate: string },
) {
  const pick = slot.clientPackageId
    ? await pickSession(tx, slot.clientId, slot.serviceIds, at.date, slot.clientPackageId)
    : null;
  const input: BookingInput = {
    clientId: slot.clientId,
    serviceIds: slot.serviceIds,
    date: at.date,
    time: at.time,
    fixedSlotId: slot.id,
    fixedDate: at.fixedDate,
    usePackage: !!pick,
    packageId: pick?.clientPackageId,
    createdBy: slot.createdBy,
  };
  return insertAppointment(tx, tenantId, input);
}

/** Marca as datas da janela que ainda não têm horário nem aviso. */
async function fill(tx: Tx, tenantId: string, slot: Slot, today: string): Promise<Filled> {
  const out: Filled = { created: [], missed: [] };
  const dates = nextDates(ruleOf(slot), today, addDays(today, WINDOW_DAYS));
  if (!dates.length) return out;
  const svc = await bookable(tx, slot.serviceIds);
  if (!svc) throw new Failed({ ok: false, code: "VALIDATION", field: "serviceIds" });
  const taken = await tx
    .select({ fixedDate: appointments.fixedDate, startsAt: appointments.startsAt })
    .from(appointments)
    .where(eq(appointments.fixedSlotId, slot.id));
  const warned = await tx
    .select({ onDate: fixedSlotMisses.onDate })
    .from(fixedSlotMisses)
    .where(eq(fixedSlotMisses.fixedSlotId, slot.id));
  const agenda = await loadAgenda(tx, dates[0]!, dates.at(-1)!, svc.bufferMin);
  const now = new Date();
  for (const date of dates) {
    const startsAt = toInstant(date, slot.time).getTime();
    if (taken.some((a) => a.fixedDate === date || a.startsAt.getTime() === startsAt)) continue;
    if (warned.some((m) => m.onDate === date)) continue;
    // Criado hoje depois da hora: não marca no passado
    if (date === todayStr(now) && startsAt <= now.getTime()) continue;
    const check = checkOn(agenda, date, slot.time, svc.durationMin);
    let reason: MissReason | null = check === "free" || check === "holiday" ? null : check;
    if (!reason) {
      const r = await bookOccurrence(tx, tenantId, slot, { date, time: slot.time, fixedDate: date });
      if (r.ok) out.created.push(date);
      else if (r.code === "SLOT_TAKEN" || r.code === "SLOT_RESERVED") reason = "busy";
      else stop(r);
    }
    if (!reason) continue;
    const [fresh] = await tx
      .insert(fixedSlotMisses)
      .values({ tenantId, fixedSlotId: slot.id, onDate: date, reason })
      .onConflictDoNothing()
      .returning({ id: fixedSlotMisses.id });
    if (fresh) out.missed.push({ date, reason });
  }
  return out;
}

type NewSlot = {
  clientId: string;
  clientPackageId: string;
  serviceIds: string[];
  rule: FixedRule;
  createdBy: string | null;
};

/** Grava a regra e já marca as próximas 4 semanas (contadas do começo dela, se for no futuro). */
export function createFixedSlot(tx: Tx, tenantId: string, input: NewSlot) {
  const today = todayStr();
  return createFrom(tx, tenantId, input, input.rule.startsOn > today ? input.rule.startsOn : today);
}

async function createFrom(
  tx: Tx,
  tenantId: string,
  input: NewSlot,
  today: string,
): Promise<ActionResult<{ id: string } & Filled>> {
  await lockTenant(tx, tenantId);
  if (!(await bookable(tx, input.serviceIds))) return fail("VALIDATION", "serviceIds");
  const [pkg] = await tx
    .select({ serviceIds: clientPackages.serviceIds })
    .from(clientPackages)
    .where(
      and(
        eq(clientPackages.id, input.clientPackageId),
        eq(clientPackages.clientId, input.clientId),
        isNull(clientPackages.cancelledAt),
      ),
    );
  if (!pkg) return fail("VALIDATION", "clientPackageId");
  if (!input.serviceIds.some((id) => pkg.serviceIds.includes(id))) return fail("VALIDATION", "serviceIds");
  const [active] = await tx
    .select({ id: fixedSlots.id })
    .from(fixedSlots)
    .where(and(eq(fixedSlots.clientPackageId, input.clientPackageId), isNull(fixedSlots.endedAt)));
  if (active) return fail("VALIDATION", "clientPackageId");
  return atomic(tx, async (sp) => {
    const [slot] = await sp
      .insert(fixedSlots)
      .values({
        tenantId,
        clientId: input.clientId,
        clientPackageId: input.clientPackageId,
        serviceIds: [...new Set(input.serviceIds)],
        ...input.rule,
        createdBy: input.createdBy,
      })
      .returning();
    return { id: slot!.id, ...(await fill(sp, tenantId, slot!, today)) };
  });
}

/**
 * Rodada de um horário fixo (robô). `packageEnded` = o pacote não tem mais sessão e a dona ainda não foi avisada
 * (marca o aviso aqui, na mesma transação). Serviço pausado ou excluído levanta erro.
 */
export async function fillWindow(
  tx: Tx,
  tenantId: string,
  slotId: string,
  today: string,
): Promise<Filled & { packageEnded: boolean }> {
  const none = { created: [], missed: [], packageEnded: false };
  await lockTenant(tx, tenantId);
  const [slot] = await tx
    .select()
    .from(fixedSlots)
    .where(and(eq(fixedSlots.id, slotId), isNull(fixedSlots.endedAt)));
  if (!slot) return none;
  const [client] = await tx.select({ phone: clients.phoneE164 }).from(clients).where(eq(clients.id, slot.clientId));
  // Cliente excluído (anonimizado): o horário fixo acaba com ele
  if (client?.phone?.startsWith("anon:")) {
    await tx.update(fixedSlots).set({ endedAt: new Date() }).where(eq(fixedSlots.id, slotId));
    return none;
  }
  const filled = await fill(tx, tenantId, slot, today);
  if (slot.renewNotifiedAt) return { ...filled, packageEnded: false };
  const left = slot.clientPackageId
    ? await pickSession(tx, slot.clientId, slot.serviceIds, today, slot.clientPackageId)
    : null;
  if (left) return { ...filled, packageEnded: false };
  await tx.update(fixedSlots).set({ renewNotifiedAt: new Date() }).where(eq(fixedSlots.id, slotId));
  return { ...filled, packageEnded: true };
}

const OPEN = ["pending_confirmation", "confirmed", "reschedule_requested"] as const;

const upcoming = (slotId: string) =>
  and(
    eq(appointments.fixedSlotId, slotId),
    gt(appointments.startsAt, new Date()),
    inArray(appointments.status, [...OPEN]),
  );

export async function endFixedSlot(
  tx: Tx,
  id: string,
  cancelFuture: boolean,
): Promise<ActionResult<{ cancelled: number }>> {
  return atomic(tx, async (sp) => {
    const [slot] = await sp
      .update(fixedSlots)
      .set({ endedAt: new Date() })
      .where(and(eq(fixedSlots.id, id), isNull(fixedSlots.endedAt)))
      .returning({ id: fixedSlots.id });
    if (!slot) throw new Failed({ ok: false, code: "NOT_FOUND" });
    if (!cancelFuture) return { cancelled: 0 };
    const rows = await sp.select({ id: appointments.id }).from(appointments).where(upcoming(id));
    for (const a of rows) stop(await setStatus(sp, a.id, "cancelled"));
    return { cancelled: rows.length };
  });
}

export async function updateFixedSlot(
  tx: Tx,
  tenantId: string,
  id: string,
  rule: FixedRule,
  today: string,
): Promise<ActionResult<{ id: string } & Filled>> {
  await lockTenant(tx, tenantId);
  const [old] = await tx
    .select()
    .from(fixedSlots)
    .where(and(eq(fixedSlots.id, id), isNull(fixedSlots.endedAt)));
  if (!old?.clientPackageId) return fail("NOT_FOUND");
  const clientPackageId = old.clientPackageId;
  return atomic(tx, async (sp) => {
    stop(await endFixedSlot(sp, id, true));
    const r = await createFrom(
      sp,
      tenantId,
      { clientId: old.clientId, clientPackageId, serviceIds: old.serviceIds, rule, createdBy: old.createdBy },
      today,
    );
    if (!r.ok) throw new Failed(r);
    // O aviso de "pacote acabou" já dado continua valendo para o mesmo pacote
    await sp.update(fixedSlots).set({ renewNotifiedAt: old.renewNotifiedAt }).where(eq(fixedSlots.id, r.data.id));
    return r.data;
  });
}

/**
 * Renovou o pacote: o horário fixo que ficou sem sessão passa a usar o novo, e os horários futuros da série ainda
 * a pagar (sem nada pago, sem desconto) ganham a sessão. Devolve quantos ganharam.
 */
export async function relinkOnRenew(
  tx: Tx,
  tenantId: string,
  clientId: string,
  clientPackageId: string,
): Promise<number> {
  await lockTenant(tx, tenantId);
  const today = todayStr();
  const [pkg] = await tx
    .select({ serviceIds: clientPackages.serviceIds })
    .from(clientPackages)
    .where(
      and(
        eq(clientPackages.id, clientPackageId),
        eq(clientPackages.clientId, clientId),
        isNull(clientPackages.cancelledAt),
      ),
    );
  if (!pkg) return 0;
  const slots = await tx
    .select()
    .from(fixedSlots)
    .where(and(eq(fixedSlots.clientId, clientId), isNull(fixedSlots.endedAt)))
    .orderBy(asc(fixedSlots.createdAt));
  if (slots.some((s) => s.clientPackageId === clientPackageId)) return 0;
  let slot: Slot | undefined;
  for (const s of slots) {
    if (!s.serviceIds.some((id) => pkg.serviceIds.includes(id))) continue;
    if (s.clientPackageId && (await pickSession(tx, clientId, s.serviceIds, today, s.clientPackageId))) continue;
    slot = s;
    break;
  }
  if (!slot) return 0;
  await tx.update(fixedSlots).set({ clientPackageId, renewNotifiedAt: null }).where(eq(fixedSlots.id, slot.id));
  const waiting = await tx
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      priceCents: appointments.priceCents,
      extraCents: appointments.extraCents,
    })
    .from(appointments)
    .where(
      and(
        upcoming(slot.id),
        isNull(appointments.clientPackageId),
        isNull(appointments.paidAt),
        isNull(appointments.promotionId),
        isNull(appointments.birthdayGiftId),
        eq(appointments.discountCents, 0),
        sql`not exists (select 1 from ${clientLedger} where ${clientLedger.appointmentId} = ${appointments.id})`,
      ),
    )
    .orderBy(asc(appointments.startsAt));
  let linked = 0;
  for (const a of waiting) {
    const booked = await tx
      .select({ id: appointmentServices.serviceId, priceCents: appointmentServices.priceCents })
      .from(appointmentServices)
      .where(eq(appointmentServices.appointmentId, a.id));
    const pick = await pickSession(tx, clientId, booked.map((b) => b.id), todayStr(a.startsAt), clientPackageId);
    if (!pick) continue;
    const { totalCents, owedCents } = totalWithSession(a.priceCents - a.extraCents, booked, pick);
    await tx
      .update(appointments)
      .set({
        priceCents: totalCents + a.extraCents,
        clientPackageId,
        ...(owedCents + a.extraCents === 0 ? { paidAt: new Date() } : {}),
      })
      .where(eq(appointments.id, a.id));
    await reserveSession(tx, { tenantId, clientId, appointmentId: a.id, pick });
    linked++;
  }
  return linked;
}

/** Datas que o robô não marcou e a dona ainda não resolveu (as que já passaram não aparecem). */
export const missedFor = (tx: Tx, slotId: string) =>
  tx
    .select({ id: fixedSlotMisses.id, onDate: fixedSlotMisses.onDate, reason: fixedSlotMisses.reason })
    .from(fixedSlotMisses)
    .where(
      and(
        eq(fixedSlotMisses.fixedSlotId, slotId),
        isNull(fixedSlotMisses.resolvedAt),
        gte(fixedSlotMisses.onDate, todayStr()),
      ),
    )
    .orderBy(asc(fixedSlotMisses.onDate));

export async function resolveMiss(
  tx: Tx,
  missId: string,
  action: "skip" | { date: string; time: string },
): Promise<ActionResult> {
  const [found] = await tx
    .select({ miss: fixedSlotMisses, slot: fixedSlots })
    .from(fixedSlotMisses)
    .innerJoin(fixedSlots, eq(fixedSlots.id, fixedSlotMisses.fixedSlotId))
    .where(and(eq(fixedSlotMisses.id, missId), isNull(fixedSlotMisses.resolvedAt)));
  if (!found) return fail("NOT_FOUND");
  const { miss, slot } = found;
  return atomic(tx, async (sp) => {
    await lockTenant(sp, miss.tenantId);
    if (action !== "skip") stop(await bookOccurrence(sp, miss.tenantId, slot, { ...action, fixedDate: miss.onDate }));
    await sp.update(fixedSlotMisses).set({ resolvedAt: new Date() }).where(eq(fixedSlotMisses.id, missId));
  });
}
