import "server-only";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { AI } from "@/db/author";
import { aiGuestMessages, clients, messages, professionals, services, tenants } from "@/db/schema";
import { loadBusy, loadFreeSlots } from "@/features/hours/free";
import { linkServices } from "@/features/public-booking/book-core";
import { slotsFor } from "@/features/public-booking/change-core";
import { findUpcoming, type NextRow } from "@/features/public-booking/home";
import { addToWaitlist } from "@/features/waitlist/core";
import { slotLabel } from "@/features/reminders/text";
import type { HistoryItem } from "@/features/bolha/reply";
import { todayStr, toInstant } from "@/lib/dates";
import { firstName } from "@/lib/names";
import { checkProposal } from "./act";
import { loadAgentConfig, type AgentConfig } from "./config";
import { proposalSchema, type Proposal } from "./proposal";
import type { AgendaTools, Period, ProposeResult } from "./tools";
import type { AgentContext } from "./prompt";

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
const HISTORY_HOURS = 24;

export type Convo = { id: string; phone: string; clientId: string | null };

export type Loaded = {
  salon: string;
  config: AgentConfig;
  services: { id: string; name: string; priceCents: number; durationMin: number; bufferMin: number }[];
  professionalId: string;
  upcoming: NextRow[];
  windowDays: number;
  context: AgentContext;
};

/** Mensagens das últimas 24 h, da ficha do cliente ou da conversa de quem ainda não é. */
export async function loadHistory(tx: Tx, convo: Convo, now: Date): Promise<(HistoryItem & { at: Date })[]> {
  const since = new Date(now.getTime() - HISTORY_HOURS * 3_600_000);
  const rows = convo.clientId
    ? await tx
        .select({ role: messages.direction, text: messages.body, at: messages.createdAt })
        .from(messages)
        .where(and(eq(messages.clientId, convo.clientId), gt(messages.createdAt, since)))
        .orderBy(desc(messages.createdAt))
        .limit(12)
    : await tx
        .select({ role: aiGuestMessages.direction, text: aiGuestMessages.body, at: aiGuestMessages.createdAt })
        .from(aiGuestMessages)
        .where(and(eq(aiGuestMessages.conversationId, convo.id), gt(aiGuestMessages.createdAt, since)))
        .orderBy(desc(aiGuestMessages.createdAt))
        .limit(12);
  return rows.reverse().map((r) => ({ role: r.role as "in" | "out", text: r.text, at: r.at }));
}

/** O que o sistema sabe e o modelo pode ver nesta conversa. Sem id e sem telefone no `context`. */
export async function loadContext(tx: Tx, tenantId: string, convo: Convo, pending: string | null, now: Date): Promise<Loaded> {
  const [t] = await getDb()
    .select({
      name: tenants.name,
      address: tenants.address,
      rules: tenants.aiRules,
      windowDays: tenants.publicWindowDays,
      waitlistOn: tenants.publicWaitlistOn,
    })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  const config = await loadAgentConfig(tx, tenantId);
  const list = await tx
    .select({
      id: services.id,
      name: services.name,
      priceCents: services.priceCents,
      durationMin: services.durationMin,
      bufferMin: services.bufferMin,
    })
    .from(services)
    .where(and(eq(services.active, true), eq(services.bookable, true), eq(services.publicVisible, true)))
    .orderBy(asc(services.name))
    .limit(40);
  const [pro] = await tx.select({ id: professionals.id }).from(professionals).where(eq(professionals.active, true)).orderBy(asc(professionals.createdAt)).limit(1);
  const upcoming = convo.clientId ? await findUpcoming(tx, tenantId, convo.clientId, now, 5) : [];
  const { week } = await loadBusy(tx, { from: todayStr(now), days: 1, professionalId: pro?.id });
  const hours = week.map((d, i) => `${WEEKDAYS[i]} ${d ? `${d.opens} às ${d.closes}` : "fechado"}`);
  const known = convo.clientId !== null;
  const [client] = convo.clientId
    ? await tx.select({ name: clients.name }).from(clients).where(eq(clients.id, convo.clientId))
    : [];
  return {
    salon: t!.name,
    config,
    services: list,
    professionalId: pro!.id,
    upcoming,
    windowDays: t!.windowDays,
    context: {
      salon: { name: t!.name, address: t!.address, hours, rules: config.rules },
      services: list,
      upcoming: upcoming.map((u) => ({ label: slotLabel(u.startsAt, now), services: u.service })),
      client: { firstName: client ? firstName(client.name) : null, known },
      levels: config.levels,
      windowDays: t!.windowDays,
      waitlistOn: t!.waitlistOn,
      pending,
    },
  };
}

const inPeriod = (time: string, p?: Period) =>
  !p || (p === "manha" ? time < "12:00" : p === "tarde" ? time >= "12:00" && time < "18:00" : time >= "18:00");

/** Ferramentas com o banco por trás. Cada uma abre a própria transação: o modelo fica fora dela. */
export function agendaTools(tenantId: string, convo: Convo, data: Loaded, now: Date): AgendaTools {
  const run = <T>(fn: (tx: Tx) => Promise<T>) => withTenant(tenantId, fn, AI);
  const ids = (list: number[]) => list.map((i) => data.services[i]!.id);
  const check = async (p: unknown): Promise<ProposeResult> => {
    const parsed = proposalSchema.safeParse(p);
    if (!parsed.success) return { ok: false, reason: "dados_invalidos" };
    const res = await run((tx) => checkProposal(tx, tenantId, convo, parsed.data, data.config.levels, now));
    if (res.ok) return { ok: true, proposal: parsed.data };
    return { ok: false, reason: res.code === "SLOT_TAKEN" ? "horario_indisponivel_use_ver_horarios" : res.code };
  };
  return {
    slots: (i) =>
      run(async (tx) => {
        const from = i.from && i.from > todayStr(now) ? i.from : todayStr(now);
        const left = Math.max(1, data.windowDays - Math.round((toInstant(from, "12:00").getTime() - toInstant(todayStr(now), "12:00").getTime()) / 86_400_000));
        let days;
        if (i.upcoming !== undefined) days = await slotsFor(tx, data.upcoming[i.upcoming]!, from, left, now);
        else {
          const svc = await linkServices(tx, ids(i.services));
          days = await loadFreeSlots(tx, { from, days: left, durationMin: svc.durationMin + svc.bufferMin, now, professionalId: data.professionalId });
        }
        const found = days
          .map((d) => ({ date: d.date, times: d.times.filter((t) => inPeriod(t, i.period)) }))
          .filter((d) => d.times.length)
          .slice(0, 3);
        // Até 4 horários, espalhados pelos dias
        const out: string[] = [];
        for (let k = 0; out.length < 4 && found.some((d) => d.times[k]); k++)
          for (const d of found) if (d.times[k] && out.length < 4) out.push(`${slotLabel(toInstant(d.date, d.times[k]!), now)} (${d.date} ${d.times[k]})`);
        return { ok: true, data: out.length ? { horarios: out.sort((a, b) => a.slice(a.lastIndexOf("(")).localeCompare(b.slice(b.lastIndexOf("(")))) } : "sem_horario" };
      }),
    proposeBook: (i) =>
      check({
        kind: "book",
        serviceIds: ids(i.services),
        professionalId: data.professionalId,
        date: i.date,
        time: i.time,
        priceCents: i.services.reduce((n, k) => n + data.services[k]!.priceCents, 0),
        name: i.name,
      }),
    proposeMove: (i) => {
      const row = data.upcoming[i.upcoming]!;
      return check({ kind: "move", appointmentId: row.id, from: row.startsAt.toISOString(), date: i.date, time: i.time });
    },
    proposeCancel: (i) => {
      const row = data.upcoming[i.upcoming]!;
      return check({ kind: "cancel", appointmentId: row.id, from: row.startsAt.toISOString() });
    },
    waitlist: (i) =>
      run(async (tx) => {
        const res = await addToWaitlist(
          tx,
          tenantId,
          {
            clientId: convo.clientId!,
            serviceIds: ids(i.services),
            weekdays: i.days,
            shifts: i.shifts,
            source: "public",
          },
          now,
        );
        return res.ok ? { ok: true, data: "anotado_na_lista_de_espera" } : { ok: false, data: res.code };
      }),
  };
}

/** Nomes para o texto da proposta. */
export function proposalNames(data: Loaded, p: Proposal) {
  if (p.kind === "book")
    return { services: p.serviceIds.map((id) => data.services.find((s) => s.id === id)?.name ?? "serviço").join(" + ") };
  return { services: data.upcoming.find((u) => u.id === p.appointmentId)?.service ?? "seu horário" };
}
