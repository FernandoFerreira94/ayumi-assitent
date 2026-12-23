"use server";

import { and, desc, eq, gt, inArray, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { staffAuthor } from "@/db/author";
import { appointments, clients, fixedSlotMisses, fixedSlots, services, tenants } from "@/db/schema";
import { allInScope } from "@/features/clients/all-in-scope";
import { syncAppointmentSafe } from "@/features/google/server";
import { messagingForInstance } from "@/features/messaging/evolution";
import { sendDirect } from "@/features/messaging/send";
import { recordMessage } from "@/features/messaging/store";
import { ownAgendaId, type Actor } from "@/features/team/permissions";
import { clientPackageList, packageSessionStatus } from "@/features/wallet/packages";
import { sessionsAvailable } from "@/features/wallet/session-use";
import { isDateStr, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import {
  bookAll,
  createFixedSlot,
  endFixedSlot,
  freeTimes,
  missedFor,
  previewDates,
  resolveMiss,
  slotProfessional,
  updateFixedSlot,
} from "./core";
import { fixedLabel, fixedScheduleText, type DateCheck, type FixedRule } from "./rules";
import { syncSeries } from "./run";

/** O que aconteceu com a mensagem ao cliente; "skipped" = não há para quem ou por onde mandar (ou ele pediu SAIR). */
export type ScheduleMessage = "sent" | "skipped" | "failed";

export type ClientFixedSlot = {
  id: string;
  clientPackageId: string | null;
  serviceIds: string[];
  /** "toda sexta, 18:00" */
  label: string;
  rule: FixedRule;
  serviceName: string;
  /** sessões do pacote já usadas (marcadas contam) e o total dele; 0/0 sem pacote */
  used: number;
  total: number;
  /** das usadas: atendimentos concluídos e os ainda por acontecer */
  done: number;
  marked: number;
  /** próximo horário marcado da série (ISO) */
  next: string | null;
  /** quantos horários futuros da série estão marcados ("Cancelar também os já marcados (N)?") */
  upcoming: number;
  /** datas que não foram marcadas e ainda esperam "Escolher outro" ou "Pular" */
  misses: { id: string; onDate: string; reason: "busy" | "blocked" | "closed" }[];
};

const id = z.string().uuid();
const date = z.string().refine(isDateStr);
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const serviceIds = z.array(id).min(1).max(5);
const dayTime = z.object({ date, time });
const items = z.array(dayTime).min(1).max(30);
const rule = z.object({
  weekday: z.number().int().min(0).max(6),
  time,
  everyWeeks: z.union([z.literal(1), z.literal(2), z.literal(4)]),
  startsOn: date,
});
const sale = { clientId: id, clientPackageId: id, serviceIds };

const invalid = (e: z.ZodError) => fail("VALIDATION", e.issues[0]?.path.join(".") || undefined);
const crashed = (e: unknown) => {
  log("error", "fixed_slot_action_failed", errCode(e));
  return fail("UNKNOWN");
};

type Tx = Parameters<typeof missedFor>[0];

/** Profissional: só cliente do recorte dela e só série que ela mesma atende. Os outros papéis: qualquer uma. */
async function mayUseSlot(tx: Tx, me: Actor, slotId: string): Promise<boolean> {
  if (me.role !== "professional") return true;
  const [s] = await tx
    .select({ clientId: fixedSlots.clientId, clientPackageId: fixedSlots.clientPackageId })
    .from(fixedSlots)
    .where(eq(fixedSlots.id, slotId));
  if (!s || !(await allInScope(tx, me, [s.clientId]))) return false;
  return (await slotProfessional(tx, { ...s, slotId })) === me.professionalId;
}

/** Quem grava: o que as regras de acesso e o histórico precisam saber. */
type Writer = Actor & { tenantId: string; userId: string; userName: string | null };

/** Molde das ações que gravam: conta com escrita, entrada validada e telas atualizadas quando dá certo. */
async function writing<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  run: (data: z.infer<S>, who: Writer) => Promise<ActionResult<T>>,
): Promise<ActionResult<T>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const p = schema.safeParse(input);
  if (!p.success) return invalid(p.error);
  try {
    const res = await run(p.data, writable);
    if (res.ok)
      for (const path of ["/agenda", "/agendamentos", "/calendario", "/pendencias", "/clientes", "/financeiro"])
        revalidatePath(path);
    return res;
  } catch (e) {
    return crashed(e);
  }
}

/** Depois do commit: falha no Google não vira erro de algo que já foi gravado. */
const syncLater = (work: Promise<unknown>) => work.catch((e) => log("warn", "fixed_slot_sync_failed", errCode(e)));

/**
 * A única mensagem ao cliente, com todas as datas, pelo WhatsApp do próprio estúdio. Nunca lança: os horários já
 * estão marcados.
 */
async function tellClient(
  tenantId: string,
  a: { clientId: string; serviceIds: string[]; label: string | null; dates: string[] },
): Promise<ScheduleMessage> {
  try {
    if (!a.dates.length) return "skipped";
    const [t] = await getDb().select({ i: tenants.whatsappInstance }).from(tenants).where(eq(tenants.id, tenantId));
    const { client, names } = await withTenant(tenantId, async (tx) => ({
      client: (
        await tx
          .select({ name: clients.name, phone: clients.phoneE164, optedOut: clients.optedOutAt })
          .from(clients)
          .where(eq(clients.id, a.clientId))
      )[0],
      names: await serviceNames(tx, a.serviceIds),
    }));
    if (!t?.i || !client?.phone || client.phone.startsWith("anon:") || client.optedOut) return "skipped";
    const text = fixedScheduleText({
      clientFirstName: firstName(client.name),
      label: a.label,
      service: names,
      dates: [...new Set(a.dates)].sort(),
    });
    const sent = await sendDirect(messagingForInstance(t.i), client.phone, text);
    if (!sent.ok) {
      log("warn", "fixed_slot_message_failed", { code: sent.code });
      return "failed";
    }
    // Já saiu: falha ao gravar na conversa não muda o resultado
    await withTenant(tenantId, (tx) =>
      recordMessage(tx, tenantId, {
        clientId: a.clientId,
        direction: "out",
        kind: "auto_reply",
        body: text,
        externalId: sent.data.id,
      }),
    ).catch((e) => log("warn", "fixed_slot_message_record_failed", errCode(e)));
    return "sent";
  } catch (e) {
    log("warn", "fixed_slot_message_failed", errCode(e));
    return "failed";
  }
}

/** "Corte + Barba", na ordem em que foram escolhidos. */
async function serviceNames(tx: Tx, ids: string[]) {
  const rows = await tx
    .select({ id: services.id, name: services.name })
    .from(services)
    .where(inArray(services.id, ids));
  return ids
    .map((i) => rows.find((r) => r.id === i)?.name)
    .filter(Boolean)
    .join(" + ");
}

export async function previewFixedAction(
  input: unknown,
): Promise<ActionResult<{ date: string; time: string; check: DateCheck; suggestions: string[] }[]>> {
  const me = await requireTenant();
  const p = z.object({ clientId: id, serviceIds, dates: items, slotId: id.optional() }).safeParse(input);
  if (!p.success) return invalid(p.error);
  try {
    const professionalId = ownAgendaId(me);
    const res = await withTenant(me.tenantId, async (tx) =>
      (await allInScope(tx, me, [p.data.clientId])) ? previewDates(tx, { ...p.data, professionalId }) : null,
    );
    if (!res) return fail("FORBIDDEN");
    return ok(res);
  } catch (e) {
    return crashed(e);
  }
}

/** Horários livres de cada data (até 31), para a grade de horários do horário fixo e dos dias avulsos. */
export async function freeTimesAction(input: unknown): Promise<ActionResult<{ date: string; times: string[] }[]>> {
  const me = await requireTenant();
  const p = z
    .object({ clientId: id, serviceIds, dates: z.array(date).min(1).max(31), slotId: id.optional() })
    .safeParse(input);
  if (!p.success) return invalid(p.error);
  try {
    const professionalId = ownAgendaId(me);
    const res = await withTenant(me.tenantId, async (tx) =>
      (await allInScope(tx, me, [p.data.clientId])) ? freeTimes(tx, { ...p.data, professionalId }) : null,
    );
    if (!res) return fail("FORBIDDEN");
    return ok(res);
  } catch (e) {
    return crashed(e);
  }
}

export async function bookAllAction(
  input: unknown,
): Promise<ActionResult<{ ids: string[]; message: ScheduleMessage }>> {
  return writing(z.object({ ...sale, items }), input, async (data, me) => {
    const { tenantId, userId } = me;
    const professionalId = ownAgendaId(me);
    const res = await withTenant(tenantId, async (tx) =>
      (await allInScope(tx, me, [data.clientId]))
        ? bookAll(tx, tenantId, { ...data, createdBy: userId, professionalId })
        : fail("FORBIDDEN"),
      staffAuthor(me),
    );
    if (!res.ok) return res;
    for (const appointmentId of res.data.ids) await syncLater(syncAppointmentSafe(tenantId, appointmentId));
    const message = await tellClient(tenantId, {
      clientId: data.clientId,
      serviceIds: data.serviceIds,
      label: null,
      dates: data.items.map((i) => i.date),
    });
    return ok({ ids: res.data.ids, message });
  });
}

type Booked = { id: string; created: string[]; missed: { date: string; reason: "busy" | "blocked" | "closed" }[] };

export async function createFixedSlotAction(
  input: unknown,
): Promise<ActionResult<Booked & { message: ScheduleMessage }>> {
  return writing(z.object({ ...sale, rule }), input, async (data, me) => {
    const { tenantId, userId } = me;
    const professionalId = ownAgendaId(me);
    const res = await withTenant(tenantId, async (tx) =>
      (await allInScope(tx, me, [data.clientId]))
        ? createFixedSlot(tx, tenantId, { ...data, createdBy: userId, professionalId })
        : fail("FORBIDDEN"),
      staffAuthor(me),
    );
    if (!res.ok) return res;
    await syncLater(syncSeries(tenantId, res.data.id, res.data.created));
    const message = await tellClient(tenantId, {
      clientId: data.clientId,
      serviceIds: data.serviceIds,
      label: fixedLabel(data.rule),
      dates: res.data.created,
    });
    return ok({ ...res.data, message });
  });
}

/** Vale para os próximos: a resposta traz o id da regra NOVA. */
export async function updateFixedSlotAction(input: unknown): Promise<ActionResult<Booked>> {
  return writing(z.object({ id, rule }), input, async (data, me) => {
    const { tenantId } = me;
    const today = todayStr();
    const from = data.rule.startsOn > today ? data.rule.startsOn : today;
    const res = await withTenant(tenantId, async (tx) =>
      (await mayUseSlot(tx, me, data.id)) ? updateFixedSlot(tx, tenantId, data.id, data.rule, from) : fail("FORBIDDEN"),
      staffAuthor(me),
    );
    if (!res.ok) return res;
    await syncLater(syncSeries(tenantId, data.id));
    await syncLater(syncSeries(tenantId, res.data.id, res.data.created));
    return res;
  });
}

export async function endFixedSlotAction(input: unknown): Promise<ActionResult<{ cancelled: number }>> {
  return writing(z.object({ id, cancelFuture: z.boolean() }), input, async (data, me) => {
    const { tenantId } = me;
    const res = await withTenant(tenantId, async (tx) =>
      (await mayUseSlot(tx, me, data.id)) ? endFixedSlot(tx, data.id, data.cancelFuture) : fail("FORBIDDEN"),
      staffAuthor(me),
    );
    if (res.ok && res.data.cancelled) await syncLater(syncSeries(tenantId, data.id));
    return res;
  });
}

export async function resolveMissAction(input: unknown): Promise<ActionResult> {
  const schema = z.object({ missId: id, action: z.union([z.literal("skip"), dayTime]) });
  return writing(schema, input, async (data, me) => {
    const { tenantId } = me;
    const { miss, res } = await withTenant(tenantId, async (tx) => {
      const [miss] = await tx
        .select({ slotId: fixedSlotMisses.fixedSlotId, onDate: fixedSlotMisses.onDate })
        .from(fixedSlotMisses)
        .where(eq(fixedSlotMisses.id, data.missId));
      if (miss && !(await mayUseSlot(tx, me, miss.slotId))) return { miss, res: fail("FORBIDDEN") };
      return { miss, res: await resolveMiss(tx, data.missId, data.action) };
    }, staffAuthor(me));
    if (res.ok && miss && data.action !== "skip") await syncLater(syncSeries(tenantId, miss.slotId, [miss.onDate]));
    return res;
  });
}

/**
 * Card "Horário fixo" da ficha; null = o cliente não tem um ativo. Com mais de um, o mais novo, salvo se `slotId`
 * pedir um (o card da agenda pede o dele).
 */
export async function loadClientFixedSlot(
  clientId: string,
  slotId?: string,
): Promise<ActionResult<ClientFixedSlot | null>> {
  const me = await requireTenant();
  const { tenantId } = me;
  if (!id.safeParse(clientId).success || !id.optional().safeParse(slotId).success) return fail("VALIDATION");
  try {
    return ok(
      await withTenant(tenantId, async (tx) => {
        if (!(await allInScope(tx, me, [clientId]))) return null;
        const [slot] = await tx
          .select()
          .from(fixedSlots)
          .where(
            and(
              eq(fixedSlots.clientId, clientId),
              isNull(fixedSlots.endedAt),
              slotId ? eq(fixedSlots.id, slotId) : undefined,
            ),
          )
          .orderBy(desc(fixedSlots.createdAt))
          .limit(1);
        if (!slot) return null;
        const pkg = (await clientPackageList(tx, clientId, todayStr())).find((p) => p.id === slot.clientPackageId);
        const sessions = pkg ? (await packageSessionStatus(tx, clientId)).get(pkg.id) : undefined;
        const future = await tx
          .select({ startsAt: appointments.startsAt })
          .from(appointments)
          .where(
            and(
              eq(appointments.fixedSlotId, slot.id),
              gt(appointments.startsAt, new Date()),
              inArray(appointments.status, ["pending_confirmation", "confirmed", "reschedule_requested"]),
            ),
          )
          .orderBy(appointments.startsAt);
        const rule: FixedRule = {
          weekday: slot.weekday,
          time: slot.time,
          everyWeeks: slot.everyWeeks,
          startsOn: slot.startsOn,
        };
        return {
          id: slot.id,
          clientPackageId: slot.clientPackageId,
          serviceIds: slot.serviceIds,
          label: fixedLabel(rule),
          rule,
          serviceName: await serviceNames(tx, slot.serviceIds),
          used: pkg ? pkg.sessionsTotal - sessionsAvailable(pkg) : 0,
          total: pkg?.sessionsTotal ?? 0,
          done: sessions?.done ?? 0,
          marked: sessions?.marked ?? 0,
          next: future[0]?.startsAt.toISOString() ?? null,
          upcoming: future.length,
          misses: await missedFor(tx, slot.id),
        };
      }),
    );
  } catch (e) {
    return crashed(e);
  }
}
