import "server-only";
import { and, eq, gt, inArray, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { SYSTEM } from "@/db/author";
import { appointments, clientPackages, clients, fixedSlots, services, tenants } from "@/db/schema";
import { syncAppointmentSafe } from "@/features/google/server";
import { weekdayOf } from "@/features/hours/slots";
import { sendToAll } from "@/features/push/core";
import type { PushPayload, PushPort } from "@/features/push/port";
import { appointmentRecipients } from "@/features/push/recipients";
import { membersOf } from "@/features/team/membership";
import { pushFromEnv } from "@/features/push/webpush";
import { formatBRL, todayStr } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { firstName } from "@/lib/names";
import { fillWindow, slotProfessional } from "./core";

/** Robô diário do horário fixo (worker) e o que ele divide com as ações: levar a série ao Google Agenda. */

/**
 * Google Agenda dos horários da série: os das datas pedidas (recém-marcados) ou, sem datas, todos os futuros
 * (encerrar e mudar: os cancelados saem da agenda). Falha do Google não desfaz nada.
 */
export async function syncSeries(tenantId: string, slotId: string, fixedDates?: string[]): Promise<void> {
  if (fixedDates && !fixedDates.length) return;
  const rows = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: appointments.id })
      .from(appointments)
      .where(
        and(
          eq(appointments.fixedSlotId, slotId),
          fixedDates ? inArray(appointments.fixedDate, fixedDates) : gt(appointments.startsAt, new Date()),
        ),
      ),
  );
  for (const a of rows) await syncAppointmentSafe(tenantId, a.id);
}

type Round = Awaited<ReturnType<typeof fillWindow>>;

const SHORT_DAYS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
const LONG_DAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const REASONS = { blocked: "bloqueada (folga)", busy: "ocupada", closed: "fora do expediente" } as const;

async function notices(tenantId: string, slotId: string, round: Round): Promise<PushPayload[]> {
  return withTenant(tenantId, async (tx) => {
    const [slot] = await tx
      .select({
        clientId: fixedSlots.clientId,
        client: clients.name,
        weekday: fixedSlots.weekday,
        time: fixedSlots.time,
        serviceIds: fixedSlots.serviceIds,
        templateId: clientPackages.templateId,
      })
      .from(fixedSlots)
      .innerJoin(clients, eq(clients.id, fixedSlots.clientId))
      .leftJoin(clientPackages, eq(clientPackages.id, fixedSlots.clientPackageId))
      .where(eq(fixedSlots.id, slotId));
    if (!slot) return [];
    const name = firstName(slot.client) ?? slot.client;
    const clientUrl = `/clientes?c=${slot.clientId}`;
    const out: PushPayload[] = round.missed.map(({ date, reason }) => ({
      title: `Horário fixo de ${name} bateu`,
      body: `${SHORT_DAYS[weekdayOf(date)]} ${date.slice(8)}/${date.slice(5, 7)} ${slot.time} está ${REASONS[reason]}. Não marquei esse dia.`,
      url: `${clientUrl}&fixo=1`,
      tag: "fixo-miss",
    }));
    if (round.packageEnded) {
      const rows = await tx
        .select({ priceCents: services.priceCents })
        .from(services)
        .where(inArray(services.id, slot.serviceIds));
      const price = formatBRL(rows.reduce((sum, s) => sum + s.priceCents, 0));
      out.push({
        title: `Pacote de ${name} acabou`,
        body: `O horário fixo de ${LONG_DAYS[slot.weekday]} ${slot.time} continua. As próximas entram como "a pagar", ${price}.`,
        url: slot.templateId ? `${clientUrl}&renovar=${slot.templateId}` : clientUrl,
        tag: "fixo-renovar",
      });
    }
    return out;
  });
}

/** Dona, gerente e quem atende a série. `undefined` (sem vínculos) = todos os aparelhos do estúdio. */
async function noticeRecipients(tenantId: string, slotId: string): Promise<Set<string> | undefined> {
  const members = await membersOf(tenantId);
  if (!members.length) return undefined;
  const who = await withTenant(tenantId, async (tx) => {
    const [s] = await tx
      .select({ clientId: fixedSlots.clientId, clientPackageId: fixedSlots.clientPackageId })
      .from(fixedSlots)
      .where(eq(fixedSlots.id, slotId));
    return s ? slotProfessional(tx, { ...s, slotId }) : undefined;
  });
  return appointmentRecipients(members, who ?? null);
}

/**
 * Uma rodada para todos os estúdios (worker, todo dia 00:20 BRT): mantém marcadas as próximas 4 semanas de cada
 * horário fixo e avisa o dono do que não deu. Rodar de novo não repete horário nem aviso (`fillWindow`).
 * Erro num horário fixo não para os outros; estúdio só consulta ou encerrado é pulado.
 */
export async function runFixedSlots(
  now = new Date(),
  push: PushPort | null = pushFromEnv(),
): Promise<{ created: number; missed: number; failed: number }> {
  const all = await getDb()
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(isNull(tenants.readOnlySince), isNull(tenants.closedAt)));
  const total = { created: 0, missed: 0, failed: 0 };
  const today = todayStr(now);
  const failed = (tenant: string, e: unknown) => {
    log("warn", "fixed_slot_failed", { tenant, ...errCode(e) });
    total.failed++;
  };
  for (const t of all) {
    let slots: { id: string }[] = [];
    try {
      slots = await withTenant(t.id, (tx) =>
        tx.select({ id: fixedSlots.id }).from(fixedSlots).where(isNull(fixedSlots.endedAt)),
      );
    } catch (e) {
      failed(t.id, e);
    }
    for (const { id } of slots) {
      try {
        const round = await withTenant(t.id, (tx) => fillWindow(tx, t.id, id, today), SYSTEM);
        total.created += round.created.length;
        total.missed += round.missed.length;
        // Depois do commit: Google e push falam com a internet e não podem segurar a trava do estúdio
        await syncSeries(t.id, id, round.created);
        if (!push || (!round.missed.length && !round.packageEnded)) continue;
        const only = await noticeRecipients(t.id, id);
        for (const payload of await notices(t.id, id, round))
          await withTenant(t.id, (tx) => sendToAll(tx, push, payload, only));
      } catch (e) {
        failed(t.id, e);
      }
    }
  }
  return total;
}
