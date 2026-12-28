"use server";

import { and, eq, gte, sql } from "drizzle-orm";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { aiRuns } from "@/db/schema";
import { haikuModel, HAIKU_MODEL } from "@/features/ai/haiku";
import { canAs } from "@/features/team/permissions";
import { dayRange, todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { writableOrReadOnly } from "@/lib/writable";
import { agentAccess } from "./access";
import { checkProposal, rehearse } from "./act";
import { runAgendaAgent, type RunLog } from "./agent";
import { agendaTools, loadContext, proposalNames } from "./context";
import { e2eFakeModel } from "./e2e-model";
import { AGENT_LIMITS } from "./limits";
import { platformAgentOn } from "./platform";
import { PROMPT_VERSION } from "./prompt";
import { proposalSchema, proposalText, type Proposal } from "./proposal";
import * as text from "./texts";
import { overBudget } from "./usage";
import { hasHesitation, isPlainYes } from "./yes";

const input = z.object({
  history: z.array(z.object({ role: z.enum(["in", "out"]), text: z.string().max(1_500) })).max(40),
  text: z.string().trim().min(1).max(1_000),
  pending: proposalSchema.nullable(),
});
export type TestInput = { history: { role: "in" | "out"; text: string }[]; text: string; pending: Proposal | null };
export type TestReply = { text: string; pending: Proposal | null };

/** Quem testa é um cliente novo, que não existe no banco. */
const NOBODY = { id: "teste", phone: "", clientId: null };

/**
 * Conversa de teste com a agenda de verdade: nada é gravado (fora o gasto) nem enviado. Funciona com a IA desligada na
 * conta, mas não com a chave geral desligada. A proposta volta do aparelho, então é conferida de novo antes de valer.
 */
export async function testAgentAction(raw: TestInput): Promise<ActionResult<TestReply>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const p = input.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  const { tenantId } = me;
  const now = new Date();
  try {
    if (!(await platformAgentOn()) || (await agentAccess(tenantId, now)) !== "ready") return fail("NOT_ALLOWED");
    const used = await withTenant(tenantId, async (tx) => {
      const [r] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(aiRuns)
        .where(and(eq(aiRuns.isTest, true), gte(aiRuns.createdAt, dayRange(todayStr(now))[0])));
      return r?.n ?? 0;
    });
    if (used >= AGENT_LIMITS.testsPerDay || (await overBudget(tenantId, now))) return fail("RATE_LIMITED");

    const record = (run: RunLog) => withTenant(tenantId, (tx) => tx.insert(aiRuns).values({ tenantId, isTest: true, ...run }));
    const { data, pending } = await withTenant(tenantId, async (tx) => {
      const loaded = await loadContext(tx, tenantId, NOBODY, null, now);
      const proposal = p.data.pending;
      const valid =
        proposal?.kind === "book" && (await checkProposal(tx, tenantId, NOBODY, proposal, loaded.config.levels, now)).ok;
      if (valid) loaded.context.pending = proposalText(proposal, proposalNames(loaded, proposal), now);
      return { data: loaded, pending: valid ? proposal : null };
    });
    const say = (body: string, next: Proposal | null = null) =>
      ok({ text: p.data.history.length ? body : `${text.intro(data.salon)} ${body}`, pending: next });

    const confirm = async () => (pending ? say(testOutcome((await rehearse(tenantId, pending, now)).kind)) : say(text.taken));
    if (p.data.pending && isPlainYes(p.data.text)) {
      await record(NO_MODEL);
      return await confirm();
    }

    const { output, run } = await runAgendaAgent(
      { ...data.context, pendingProposal: pending, history: p.data.history, text: p.data.text },
      { callModel: e2eFakeModel() ?? haikuModel(), tools: { ...agendaTools(tenantId, NOBODY, data, now), waitlist }, now: () => new Date() },
    );
    await record(run);
    // Recuou: a proposta não volta para o aparelho
    const kept = hasHesitation(p.data.text) ? null : pending;
    switch (output.kind) {
      case "reply":
      case "misunderstood":
        return say(output.text, kept);
      case "proposal":
        return say(proposalText(output.proposal, proposalNames(data, output.proposal), now), output.proposal);
      case "accept":
        return await confirm();
      case "handoff":
        return say(`${text.callPerson(data.salon)} (No WhatsApp, a IA chamaria você aqui.)`);
      case "silent":
        return say("(Aqui a IA não responderia.)", kept);
      case "failed":
        return say(`${text.failure} (A IA falhou desta vez e chamaria você.)`);
    }
  } catch (e) {
    log("error", "agenda_ai_test_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** No teste ninguém entra na lista de espera. */
const waitlist = async () => ({ ok: false as const, data: "indisponivel" });

/** O "sim" não chama o modelo, mas conta como mensagem de teste. */
const NO_MODEL: RunLog = {
  output: "accept",
  tools: [],
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  costMicros: 0,
  latencyMs: 0,
  model: HAIKU_MODEL,
  promptVersion: PROMPT_VERSION,
};

function testOutcome(kind: Awaited<ReturnType<typeof rehearse>>["kind"]): string {
  switch (kind) {
    case "booked":
      return "No WhatsApp, este horário seria marcado agora.";
    case "awaiting":
      return "No WhatsApp, este pedido iria para você aprovar.";
    case "payment":
      return "No WhatsApp, o horário ficaria guardado e a IA mandaria a cobrança do sinal.";
    case "taken":
      return text.taken;
    case "expired":
      return text.changed;
    default:
      return "No WhatsApp, a IA chamaria você aqui.";
  }
}
