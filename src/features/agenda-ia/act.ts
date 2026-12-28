import "server-only";
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { AI } from "@/db/author";
import { withTenant, type Tx } from "@/db/client";
import { aiConversations, aiGuestMessages, appointments, clients } from "@/db/schema";
import { setStatus } from "@/features/appointments/core";
import { lockTenant } from "@/features/blocks/core";
import { syncAppointmentSafe } from "@/features/google/server";
import { recordMessage } from "@/features/messaging/store";
import { Abort, bookInCore, clientFor, linkServices, slotFor } from "@/features/public-booking/book-core";
import { confirmBooked } from "@/features/public-booking/book";
import { announce, realChangeDeps, type Change, type ChangeDeps } from "@/features/public-booking/change";
import { moveInCore, requestInCore, slotsFor, stillSeen } from "@/features/public-booking/change-core";
import { clientActions } from "@/features/public-booking/change-rules";
import { findUpcoming, type NextRow } from "@/features/public-booking/home";
import { loadPublicTeam } from "@/features/public-booking/offers";
import type { PixCharge } from "@/features/public-booking/pay-rules";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { hasPgCode } from "@/lib/pg-error";
import { loadAgentConfig } from "./config";
import type { Levels } from "./config-rules";
import { AGENT_LIMITS } from "./limits";
import { proposalSchema, type Proposal } from "./proposal";

export type Outcome =
  | { kind: "booked" | "awaiting" | "moved" | "requested" | "cancelled"; appointmentId: string }
  | { kind: "payment"; appointmentId: string; payUrl: string | null; pix: PixCharge | null }
  | { kind: "taken" | "expired" | "closed" | "handoff" | "none" };

export type ActDeps = {
  afterBooked: (tenantId: string, appointmentId: string, now: Date) => Promise<void>;
  change: () => ChangeDeps;
};
const realDeps: ActDeps = { afterBooked: confirmBooked, change: realChangeDeps };

/** O que precisa sair depois do commit. */
type After = { booked: string } | { change: Change } | { calendar: string } | null;
type Done = { outcome: Outcome; after: After };
const done = (outcome: Outcome, after: After = null): Done => ({ outcome, after });

/** O horário do cliente que a proposta cita; null = não é dele, mudou ou não está mais em aberto. */
async function proposed(
  tx: Tx,
  tenantId: string,
  clientId: string | null,
  p: { appointmentId: string; from: string },
  now: Date,
): Promise<NextRow | null> {
  if (!clientId) return null;
  const row = (await findUpcoming(tx, tenantId, clientId, now, 10)).find((r) => r.id === p.appointmentId);
  return row && row.startsAt.getTime() === new Date(p.from).getTime() ? row : null;
}

/** Sem equipe, o link não escolhe profissional: é a agenda da própria pessoa. */
const proOf = (team: Awaited<ReturnType<typeof loadPublicTeam>>, p: { professionalId: string }) => (team ? p.professionalId : undefined);

/** Valor e horário de um pedido de agendar, como seriam gravados agora. Lança `Abort` se não dá. */
async function planned(tx: Tx, tenantId: string, p: Extract<Proposal, { kind: "book" }>, now: Date) {
  const svc = await linkServices(tx, p.serviceIds);
  const team = await loadPublicTeam(tx);
  await slotFor(tx, tenantId, svc, { ...p, professionalId: proOf(team, p) }, team, now);
  return { priceCents: team ? p.priceCents : svc.priceCents, professionalId: proOf(team, p) };
}

/** Confere antes de perguntar "Posso confirmar?": nível, dono do horário, prazo, valor e vaga. */
export async function checkProposal(
  tx: Tx,
  tenantId: string,
  who: { clientId: string | null },
  p: Proposal,
  levels: Levels,
  now: Date,
): Promise<ActionResult<null>> {
  try {
    if (p.kind === "book") {
      if (levels.book === "off") return fail("NOT_ALLOWED");
      if (!who.clientId && !p.name) return fail("VALIDATION", "name");
      const { priceCents } = await planned(tx, tenantId, p, now);
      return priceCents === p.priceCents ? ok(null) : fail("VALIDATION", "price");
    }
    const level = p.kind === "move" ? levels.reschedule : levels.cancel;
    if (level === "off") return fail("NOT_ALLOWED");
    const row = await proposed(tx, tenantId, who.clientId, p, now);
    if (!row) return fail("APPOINTMENT_CLOSED");
    const actions = clientActions({ ...row.facts, needsOk: level === "ask" }, now);
    if (p.kind === "cancel") return actions.cancel ? ok(null) : fail("APPOINTMENT_CLOSED");
    if (!actions.reschedule) return fail("APPOINTMENT_CLOSED");
    const free = await slotsFor(tx, row, p.date, 1, now);
    return free.some((d) => d.times.includes(p.time)) ? ok(null) : fail("SLOT_TAKEN", "time");
  } catch (e) {
    if (e instanceof Abort) return e.result;
    throw e;
  }
}

/** Grava o agendamento. Quem ainda não é cliente vira cliente aqui, e a conversa passa para a ficha. */
async function book(
  tx: Tx,
  tenantId: string,
  convo: { id: string; phone: string; clientId: string | null },
  p: Extract<Proposal, { kind: "book" }>,
  levels: Levels,
  now: Date,
): Promise<Done> {
  if (levels.book === "off") return done({ kind: "handoff" });
  const needsOk = levels.book === "ask";
  const plan = await planned(tx, tenantId, p, now);
  if (plan.priceCents !== p.priceCents) return done({ kind: "expired" });
  const booked = await bookInCore(
    tx,
    tenantId,
    {
      client: async () => convo.clientId ?? (await adopt(tx, tenantId, convo, p.name)),
      serviceIds: p.serviceIds,
      professionalId: plan.professionalId,
      date: p.date,
      time: p.time,
      pay: "auto",
      via: "ai",
      needsOk,
    },
    now,
  );
  const after = { booked: booked.id };
  if (booked.payUrl || booked.pix)
    return done({ kind: "payment", appointmentId: booked.id, payUrl: booked.payUrl, pix: booked.pix }, after);
  return done({ kind: needsOk ? "awaiting" : "booked", appointmentId: booked.id }, after);
}

async function adopt(tx: Tx, tenantId: string, convo: { id: string; phone: string }, name: string | undefined) {
  const client = await clientFor(tx, tenantId, convo.phone, name, undefined);
  const guest = await tx.select().from(aiGuestMessages).where(eq(aiGuestMessages.conversationId, convo.id)).orderBy(aiGuestMessages.createdAt);
  for (const m of guest)
    await recordMessage(tx, tenantId, {
      clientId: client.id,
      direction: m.direction,
      kind: m.direction === "in" ? "client" : "ai",
      body: m.body,
      externalId: m.externalId,
      createdAt: m.createdAt,
    });
  await tx.delete(aiGuestMessages).where(eq(aiGuestMessages.conversationId, convo.id));
  await tx.update(aiConversations).set({ clientId: client.id }).where(eq(aiConversations.id, convo.id));
  return client.id;
}

async function change(
  tx: Tx,
  tenantId: string,
  clientId: string | null,
  p: Extract<Proposal, { kind: "move" | "cancel" }>,
  levels: Levels,
  now: Date,
): Promise<Done> {
  const level = p.kind === "move" ? levels.reschedule : levels.cancel;
  if (level === "off") return done({ kind: "handoff" });
  const row = await proposed(tx, tenantId, clientId, p, now);
  if (!row) return done({ kind: "closed" });
  // Nem tudo que o salão faz passa pela trava dele (ex.: cancelar): segura a linha até o commit
  const [held] = await tx.select({ id: appointments.id }).from(appointments).where(stillSeen(row)).for("update");
  if (!held) return done({ kind: "closed" });
  const actions = clientActions({ ...row.facts, needsOk: level === "ask" }, now);
  const [{ name: clientName }] = await tx.select({ name: clients.name }).from(clients).where(eq(clients.id, clientId!));
  const base = { id: row.id, professionalId: row.professionalId, clientName, startsAt: row.startsAt };
  const requested = (kind: "ask_reschedule" | "ask_cancel") =>
    done({ kind: "requested", appointmentId: row.id }, { change: { ...base, kind } });

  if (p.kind === "move") {
    if (!actions.reschedule) return done({ kind: "closed" });
    if (actions.reschedule === "request") {
      const free = await slotsFor(tx, row, p.date, 1, now);
      if (!free.some((d) => d.times.includes(p.time))) return done({ kind: "taken" });
      return (await requestInCore(tx, row, { date: p.date, time: p.time }, "ai", now)) ? requested("ask_reschedule") : done({ kind: "closed" });
    }
    const moved = await moveInCore(tx, tenantId, row, p, now);
    if (!moved.ok) return done({ kind: moved.code === "SLOT_TAKEN" ? "taken" : "closed" });
    const { startsAt, confirmed } = moved.data;
    return done({ kind: "moved", appointmentId: row.id }, { change: { ...base, kind: "moved", startsAt, confirmed } });
  }

  if (!actions.cancel) return done({ kind: "closed" });
  // Sozinha só dentro do prazo e sem dinheiro envolvido; senão a pessoa decide
  if (actions.reschedule === "now" && row.facts.paidCents === 0) {
    const r = await setStatus(tx, row.id, "cancelled", now, null, false);
    return r.ok ? done({ kind: "cancelled", appointmentId: row.id }, { calendar: row.id }) : done({ kind: "closed" });
  }
  return (await requestInCore(tx, row, null, "ai", now)) ? requested("ask_cancel") : done({ kind: "closed" });
}

/** Desfaz tudo no modo teste, levando o resultado junto. */
class DryRun extends Error {
  constructor(readonly outcome: Outcome) {
    super("agenda_ia_dry_run");
  }
}

/** O mesmo caminho do "sim", desfeito no fim: diz o que aconteceria. Só agendar, como cliente novo. */
export async function rehearse(tenantId: string, p: Extract<Proposal, { kind: "book" }>, now: Date): Promise<Outcome> {
  try {
    return await withTenant(
      tenantId,
      async (tx): Promise<Outcome> => {
        await lockTenant(tx, tenantId);
        const { levels } = await loadAgentConfig(tx, tenantId);
        const out = await book(tx, tenantId, { id: randomUUID(), phone: TEST_PHONE, clientId: null }, p, levels, now);
        throw new DryRun(out.outcome);
      },
      AI,
    );
  } catch (e) {
    if (e instanceof DryRun) return e.outcome;
    if (hasPgCode(e, "23P01")) return { kind: "taken" };
    if (e instanceof Abort) return { kind: abortKind(e) };
    throw e;
  }
}

/** Nunca vai ao banco nem ao WhatsApp: a transação do teste é desfeita. */
const TEST_PHONE = "+5500900000000";

const abortKind = (e: Abort) => {
  const code = e.result.ok ? "UNKNOWN" : e.result.code;
  return code === "SLOT_TAKEN" ? "taken" : code === "NOT_FOUND" ? "closed" : "handoff";
};

/**
 * O "sim" do cliente. Numa transação: trava o salão, gasta a proposta (uma vez só), relê níveis e prazo e grava.
 * Se não der, a proposta continua gasta e nada muda. Avisos saem depois do commit.
 */
export async function runProposal(
  tenantId: string,
  conversationId: string,
  now: Date,
  deps: ActDeps = realDeps,
  opts: { dryRun?: boolean } = {},
): Promise<Outcome> {
  let result: Done;
  try {
    result = await withTenant(
      tenantId,
      async (tx) => {
        await lockTenant(tx, tenantId);
        const [convo] = await tx.select().from(aiConversations).where(eq(aiConversations.id, conversationId)).for("update");
        const parsed = proposalSchema.safeParse(convo?.proposal);
        if (!convo || !parsed.success) return done({ kind: "none" });
        await tx.update(aiConversations).set({ proposal: sql`null`, proposalAt: null }).where(eq(aiConversations.id, convo.id));
        if (!convo.proposalAt || now.getTime() - convo.proposalAt.getTime() > AGENT_LIMITS.proposalMinutes * 60_000)
          return done({ kind: "expired" });
        const { levels } = await loadAgentConfig(tx, tenantId);
        const p = parsed.data;
        let out: Done;
        try {
          // Ponto de volta: se a gravação falhar, só ela desfaz; a proposta continua gasta
          out = await tx.transaction((sp) =>
            p.kind === "book" ? book(sp, tenantId, convo, p, levels, now) : change(sp, tenantId, convo.clientId, p, levels, now),
          );
        } catch (e) {
          if (hasPgCode(e, "23P01")) return done({ kind: "taken" });
          if (!(e instanceof Abort)) throw e;
          return done({ kind: abortKind(e) });
        }
        if (opts.dryRun) throw new DryRun(out.outcome);
        return out;
      },
      AI,
    );
  } catch (e) {
    if (e instanceof DryRun) return e.outcome;
    throw e;
  }
  await afterwards(tenantId, result.after, now, deps);
  return result.outcome;
}

async function afterwards(tenantId: string, after: After, now: Date, deps: ActDeps) {
  if (!after) return;
  try {
    if ("booked" in after) await deps.afterBooked(tenantId, after.booked, now);
    else if ("change" in after) {
      const change = deps.change();
      // Remarcação feita: o push sai pela fila de mudanças da agenda, que respeita o silêncio. Pedido toca aqui
      await announce(tenantId, after.change, now, after.change.kind === "moved" ? { ...change, push: null } : change);
    }
    else await syncAppointmentSafe(tenantId, after.calendar);
  } catch (e) {
    log("warn", "agenda_ai_after_failed", errCode(e));
  }
}
