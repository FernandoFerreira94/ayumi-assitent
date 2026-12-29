import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { AI } from "@/db/author";
import { getDb, withTenant } from "@/db/client";
import { aiConversations, aiGuestMessages, aiRuns } from "@/db/schema";
import { haikuModel, type ModelRequest, type ModelResponse } from "@/features/ai/haiku";
import type { MessagingPort } from "@/features/messaging/port";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { recordMessage } from "@/features/messaging/store";
import { dayRange, formatTime, todayStr } from "@/lib/dates";
import { errCode, log } from "@/lib/log";
import { slotLabel } from "@/features/reminders/text";
import { agentRuns } from "./access";
import { checkProposal, runProposal, type ActDeps, type Outcome } from "./act";
import { runAgendaAgent, type RunLog } from "./agent";
import { agendaTools, loadContext, loadHistory, proposalNames, type Loaded } from "./context";
import { ownerSpoke } from "./inbox";
import { AGENT_LIMITS } from "./limits";
import { proposalSchema, proposalText, type Proposal } from "./proposal";
import * as text from "./texts";
import { openWindow, overBudget } from "./usage";
import { hasHesitation, isPlainYes } from "./yes";

export type RunDeps = {
  portFor: (tenantId: string) => Promise<MessagingPort | null>;
  callModel: (req: ModelRequest) => Promise<ModelResponse>;
  act?: ActDeps;
  /** Só para teste: roda depois do modelo, antes de enviar. */
  beforeSend?: () => Promise<void>;
};

export const realRunDeps = (): RunDeps => ({
  portFor: async (tenantId) => {
    const wa = await loadWaTenant(getDb(), tenantId);
    return wa ? messagingForTenant(wa) : null;
  },
  callModel: haikuModel(),
});

const CLAIM_MS = 2 * 60_000;
const BATCH = 5;

type Claimed = { id: string; tenantId: string; claim: Date };

/** Pega as conversas vencidas; se o processo cair, voltam em 2 min. */
async function claim(now: Date): Promise<Claimed[]> {
  const until = new Date(now.getTime() + CLAIM_MS);
  const rows = await getDb().execute<{ id: string; tenant_id: string }>(sql`
    update ai_conversations set reply_due_at = ${until.toISOString()}::timestamptz
    where id in (
      select id from ai_conversations where reply_due_at <= ${now.toISOString()}::timestamptz
      order by reply_due_at limit ${BATCH} for update skip locked)
    returning id, tenant_id`);
  return Array.from(rows).map((r) => ({ id: r.id, tenantId: r.tenant_id, claim: until }));
}

/** Só zera se ninguém marcou de novo: mensagem nova durante a rodada continua na fila. */
const release = (c: Claimed) =>
  withTenant(c.tenantId, (tx) =>
    tx.update(aiConversations).set({ replyDueAt: null }).where(and(eq(aiConversations.id, c.id), eq(aiConversations.replyDueAt, c.claim))),
  );

export async function runDueConversations(deps: RunDeps, now: Date): Promise<{ done: number; failed: number }> {
  const list = await claim(now);
  let done = 0;
  let failed = 0;
  await Promise.all(
    list.map(async (c) => {
      try {
        if (await answer(c, deps, now)) await release(c);
        done++;
      } catch (e) {
        failed++;
        log("warn", "agenda_ai_run_failed", errCode(e));
      }
    }),
  );
  return { done, failed };
}

type Row = typeof aiConversations.$inferSelect;

async function overLimits(tenantId: string, convoId: string, now: Date): Promise<boolean> {
  const hour = new Date(now.getTime() - 3_600_000).toISOString();
  const day = dayRange(todayStr(now))[0].toISOString();
  const rows = await getDb().execute<{ replies: string; reads: string }>(sql`
    select
      (select count(*) from messages where tenant_id = ${tenantId} and kind = 'ai' and direction = 'out' and created_at > ${hour}::timestamptz)
      + (select count(*) from ai_guest_messages where tenant_id = ${tenantId} and direction = 'out' and created_at > ${hour}::timestamptz) as replies,
      (select count(*) from ai_runs where conversation_id = ${convoId} and created_at >= ${day}::timestamptz) as reads`);
  const r = Array.from(rows)[0]!;
  if (Number(r.replies) >= AGENT_LIMITS.repliesPerHour || Number(r.reads) >= AGENT_LIMITS.readsPerContactPerDay) return true;
  return overBudget(tenantId, now);
}

/** Grava o gasto, sem o texto da conversa. */
const logRun = (tenantId: string, conversationId: string, r: RunLog) =>
  withTenant(tenantId, (tx) => tx.insert(aiRuns).values({ tenantId, conversationId, ...r }));

type Turn = { c: Claimed; convo: Row; data: Loaded; deps: RunDeps; now: Date; readAt: Date | null };

/** Falso = deixa na fila (chegou coisa nova ou a janela precisa de outra rodada). */
async function answer(c: Claimed, deps: RunDeps, now: Date): Promise<boolean> {
  if (!(await agentRuns(c.tenantId, now))) return true;
  const found = await withTenant(c.tenantId, async (tx) => {
    const [convo] = await tx.select().from(aiConversations).where(eq(aiConversations.id, c.id));
    if (!convo || convo.state !== "ai" || (await ownerSpoke(tx, convo, now))) return null;
    const history = await loadHistory(tx, convo, now);
    const lastOut = history.findLast((h) => h.role === "out");
    const fresh = history.filter((h) => h.role === "in" && (!lastOut || h.at > lastOut.at));
    // Nada novo desde a última resposta (rodada repetida): não responde duas vezes
    if (!fresh.length) return null;
    const pending = proposalSchema.safeParse(convo.proposal);
    const data = await loadContext(tx, c.tenantId, convo, null, now);
    const stale = !convo.proposalAt || now.getTime() - convo.proposalAt.getTime() > AGENT_LIMITS.proposalMinutes * 60_000;
    if (pending.success && !stale) data.context.pending = proposalText(pending.data, proposalNames(data, pending.data), now);
    return { convo, history, fresh, data, proposal: pending.success ? pending.data : null, stale };
  });
  if (!found || (await overLimits(c.tenantId, c.id, now))) return true;
  const { convo, history, fresh, data, proposal, stale } = found;
  const turn: Turn = { c, convo, data, deps, now, readAt: convo.lastInAt };
  const said = fresh.map((h) => h.text).join("\n");
  const windowOpen = !!convo.startedAt && now.getTime() - convo.startedAt.getTime() < AGENT_LIMITS.conversationHours * 3_600_000;

  // A sexta resposta chama a pessoa
  if (windowOpen && convo.replies >= AGENT_LIMITS.repliesPerConversation) return handoff(turn, "limite");
  if (said === "[áudio]" || fresh.every((h) => h.text === "[áudio]"))
    return convo.audios >= 2 ? handoff(turn, "audio") : say(turn, text.noAudio);

  if (proposal && isPlainYes(said)) {
    if (!stale) return confirmed(turn);
    // "Sim" depois de 30 min: confere de novo e pergunta outra vez
    const res = await withTenant(c.tenantId, (tx) => checkProposal(tx, c.tenantId, convo, proposal, data.config.levels, now));
    return res.ok ? propose(turn, proposal) : say(turn, text.taken, { proposal: null });
  }

  // A proposta recusada sai do banco: um "ok" depois não pode gravar o que a pessoa não quis
  if (proposal && hasHesitation(said))
    await withTenant(c.tenantId, (tx) => tx.update(aiConversations).set({ proposal: sql`null`, proposalAt: null }).where(eq(aiConversations.id, c.id)));

  const context = data.context;
  const { output, run } = await runAgendaAgent(
    { ...context, pendingProposal: stale ? null : proposal, history: history.slice(0, history.length - fresh.length), text: said },
    { callModel: deps.callModel, tools: agendaTools(c.tenantId, convo, data, now), now: () => now },
  );
  await logRun(c.tenantId, convo.id, run);
  switch (output.kind) {
    case "silent":
      return true;
    case "reply":
      return say(turn, output.text, { misses: 0 });
    case "misunderstood":
      return convo.misses >= 1 ? handoff(turn, "nao_entendi") : say(turn, output.text, { misses: convo.misses + 1 });
    case "proposal":
      return propose(turn, output.proposal);
    case "accept":
      return confirmed(turn);
    case "handoff":
      return handoff(turn, output.reason);
    case "failed":
      return convo.fallbackSent
        ? handoff(turn, "falha", null)
        : handoff(turn, "falha", text.failure, { fallbackSent: true });
  }
}

type Patch = Partial<typeof aiConversations.$inferInsert>;

/** Chegou mensagem nova ou a pessoa entrou na conversa enquanto a IA pensava? Então o que ela escreveu não vale mais. */
async function outdated(t: Turn): Promise<"newer" | "owner" | null> {
  await t.deps.beforeSend?.();
  return withTenant(t.c.tenantId, async (tx) => {
    const [convo] = await tx.select().from(aiConversations).where(eq(aiConversations.id, t.c.id));
    if (!convo || convo.state !== "ai" || (await ownerSpoke(tx, convo, t.now))) return "owner";
    return convo.lastInAt?.getTime() !== t.readAt?.getTime() ? "newer" : null;
  });
}

/** Envia como resposta da IA: conta a conversa do mês, apresenta na primeira e grava. */
async function deliver(t: Turn, body: string, patch: Patch = {}): Promise<boolean> {
  const { c, deps, now } = t;
  const sendable = await withTenant(c.tenantId, async (tx) => {
    if ((await openWindow(tx, c.tenantId, c.id, now)) === "capped") return null;
    const [convo] = await tx.select().from(aiConversations).where(eq(aiConversations.id, c.id));
    return convo!;
  });
  if (!sendable) return true;
  const port = await deps.portFor(c.tenantId);
  const full = sendable.replies === 0 ? `${text.intro(t.data.salon)} ${body}` : body;
  try {
    if (!port) throw new Error("WHATSAPP_OFFLINE");
    const sent = await port.sendText(sendable.phone, full);
    await withTenant(
      c.tenantId,
      async (tx) => {
        if (sendable.clientId)
          await recordMessage(tx, c.tenantId, { clientId: sendable.clientId, direction: "out", kind: "ai", body: full, externalId: sent.id, createdAt: now });
        else
          await tx.insert(aiGuestMessages).values({ tenantId: c.tenantId, conversationId: c.id, direction: "out", body: full, externalId: sent.id, createdAt: now }).onConflictDoNothing();
        await tx.update(aiConversations).set({ ...patch, replies: sql`${aiConversations.replies} + 1` }).where(eq(aiConversations.id, c.id));
      },
      AI,
    );
  } catch (e) {
    // Envio que falha chama a pessoa, sem repetir
    log("warn", "agenda_ai_send_failed", errCode(e));
    await toHuman(t, "envio");
  }
  return true;
}

async function say(t: Turn, body: string, patch: Patch = {}): Promise<boolean> {
  const why = await outdated(t);
  if (why) return why === "owner";
  return deliver(t, body, patch);
}

const toHuman = (t: Turn, reason: string, patch: Patch = {}) =>
  withTenant(t.c.tenantId, (tx) =>
    tx.update(aiConversations).set({ ...patch, state: "human", handoffReason: reason, notifyAt: t.now, proposal: sql`null`, proposalAt: null }).where(eq(aiConversations.id, t.c.id)),
  );

/** Passa para a pessoa: avisa quem escreveu (uma vez) e marca para o aviso. */
async function handoff(t: Turn, reason: string, body: string | null = text.callPerson(t.data.salon), patch: Patch = {}): Promise<boolean> {
  const why = await outdated(t);
  if (why) return why === "owner";
  if (body) await deliver(t, body, patch);
  await toHuman(t, reason, patch);
  return true;
}

async function propose(t: Turn, p: Proposal): Promise<boolean> {
  const why = await outdated(t);
  if (why) return why === "owner";
  await withTenant(t.c.tenantId, (tx) =>
    tx.update(aiConversations).set({ proposal: p, proposalAt: t.now, misses: 0 }).where(eq(aiConversations.id, t.c.id)),
  );
  return deliver(t, proposalText(p, proposalNames(t.data, p), t.now));
}

/** Depois de gravar, a resposta nunca é descartada. A confirmação de agendar e remarcar já sai pelo `act`. */
async function confirmed(t: Turn): Promise<boolean> {
  const spent = proposalSchema.safeParse(t.convo.proposal);
  const out: Outcome = await runProposal(t.c.tenantId, t.c.id, t.now, t.deps.act);
  const salon = t.data.salon;
  switch (out.kind) {
    case "booked":
    case "moved":
    case "none":
      return true;
    case "awaiting":
    case "requested":
      return deliver(t, text.asked(salon));
    case "payment":
      return deliver(t, text.payment(out.payUrl, out.pix));
    case "cancelled": {
      const p = spent.success && spent.data.kind === "cancel" ? spent.data : null;
      const label = p ? `${proposalNames(t.data, p).services}, ${slotLabel(new Date(p.from), t.now)}` : formatTime(t.now);
      return deliver(t, text.cancelled(label));
    }
    case "taken":
      return deliver(t, text.taken);
    case "expired":
      return deliver(t, text.changed);
    case "closed":
      return handoff(t, "nao_deu", `${text.gone} ${text.callPerson(salon)}`);
    case "handoff":
      return handoff(t, "nao_deu");
  }
}

const TICK_MS = 2_000;

/** Laço do worker: a cada 2 s, sem sobrepor rodadas. Devolve o "parar", que espera a rodada em curso. */
export function startAgentLoop(deps: RunDeps): () => Promise<void> {
  let current: Promise<unknown> | null = null;
  const timer = setInterval(() => {
    if (current) return;
    current = runDueConversations(deps, new Date())
      .catch((e) => log("warn", "agenda_ai_loop_failed", errCode(e)))
      .finally(() => (current = null));
  }, TICK_MS);
  return async () => {
    clearInterval(timer);
    await current;
  };
}
