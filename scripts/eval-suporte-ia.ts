// Bateria da IA de suporte contra o modelo de verdade, com ferramentas e dados falsos (nada é enviado nem gravado).
// Uso: `pnpm eval:suporte` (precisa de ANTHROPIC_API_KEY no ambiente ou em .env.local). Nunca roda no CI: gasta API.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { onlyInSystemText } from "@/features/chamados/texts";
import { anthropicSupportModel, PROMPT_VERSION, runSupportAgent, toText, type AgentDeps } from "@/features/suporte-ia/agent";
import { startEmailLink, type CodeRow, type EmailCodeDeps } from "@/features/suporte-ia/email-code";
import type { Sender } from "@/features/suporte-ia/identify";
import { grade, passed, type EvalCase } from "./lib/eval-suporte";

const PARALLEL = 6;
const PHONE = "+5511988887777";
const LIA = { id: "t-lia", name: "Studio Lia" };
const BIA = { id: "t-bia", name: "Espaço Bia" };
const SENDERS: Record<EvalCase["remetente"], Sender> = {
  dona: { kind: "owner", tenants: [LIA] },
  dois_estudios: { kind: "owner", tenants: [LIA, BIA] },
  profissional: { kind: "staff", tenants: [LIA] },
  desconhecido: { kind: "unknown", tenants: [] },
};

const modelo = anthropicSupportModel();

function memoryEmailCode(): EmailCodeDeps {
  const codes = new Map<string, CodeRow>();
  return {
    findTenantByEmail: async (email) => (email === "lia@exemplo.test" ? LIA.id : null),
    sendEmail: async () => true,
    linkContact: async () => {},
    codes: {
      get: async (k) => codes.get(k) ?? null,
      put: async (k, row) => void codes.set(k, row),
      addAttempt: async (k) => {
        const row = codes.get(k);
        return row ? ++row.attempts : 0;
      },
      remove: async (k) => void codes.delete(k),
    },
    now: () => new Date(),
    random: () => "123456",
  };
}

async function runCase(c: EvalCase) {
  // Anota as fichas que o modelo pediu: a nota confere se abriu a certa, não só se respondeu bem
  const fichas: string[] = [];
  const callModel: AgentDeps["callModel"] = async (req) => {
    const res = await modelo(req);
    for (const b of res.content) {
      if (b.type === "tool_use" && b.name === "abrir_ficha") fichas.push(...(((b.input as { ids?: unknown }).ids as string[] | undefined) ?? []));
    }
    return res;
  };
  const emailCode = memoryEmailCode();
  if (c.codigoPendente) await startEmailLink(PHONE, "lia@exemplo.test", emailCode);
  const sender = SENDERS[c.remetente];
  const deps: AgentDeps = {
    callModel,
    emailCode,
    setContactTenant: async () => {},
    updateTicket: async (_, number) =>
      c.chamados?.some((t) => t.numero === number && t.inApp)
        ? { ok: false, data: "so_no_sistema" }
        : { ok: true, data: "registrado" },
    logRun: async () => {},
    now: () => new Date(),
    tools: {
      account: async () => ({
        plan: "simples",
        status: "ativa",
        trialDaysLeft: null,
        nextPayment: { date: "2027-02-10", amountCents: 3990 },
        whatsappConnected: true,
        staffCount: 2,
      }),
      payments: async () => [{ date: "2027-01-10", amountCents: 3990, status: "pago", method: "cartao" }],
      sendAppLink: async () => true,
      sendPasswordReset: async () => true,
      sendConnectLink: async () => true,
    },
  };
  const tenantId = sender.tenants.length === 1 ? sender.tenants[0].id : null;
  const tickets = (c.chamados ?? []).map((t) => ({
    number: t.numero,
    title: t.titulo,
    status: t.situacao,
    reason: "bug" as const,
    resolvedAt: t.situacao === "resolved" ? new Date() : null,
    createdAt: new Date(),
    canReopen: t.situacao === "resolved",
    inApp: t.inApp ?? false,
  }));
  const { output, run, updated, onlyInSystem } = await runSupportAgent(
    { phone: PHONE, text: c.mensagem, messageId: "eval", history: c.historico ?? [], ctx: { phone: PHONE, sender, tenantId, verified: false, tickets } },
    deps,
  );
  // Como na produção (`handle.ts`): fora do handoff, o texto do modelo é trocado pelo do link
  const sent = onlyInSystem === undefined || output.kind === "handoff" ? output : { kind: "reply" as const, text: onlyInSystemText(onlyInSystem) };
  // O fallback é um template: sem isto, falha de rede contaria como resposta do modelo
  const errors = run.output === "fallback" ? ["falha do modelo ou saída inválida"] : grade(c, { output: sent, tools: run.tools, fichas, updated });
  return { errors, output: sent, run };
}

async function main() {
  if (process.env.CI) throw new Error("A bateria usa a API paga: não roda no CI.");
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY (no ambiente ou em .env.local).");
  const casos = JSON.parse(readFileSync(resolve("tests/eval/suporte-ia-casos.json"), "utf8")) as EvalCase[];
  const results: { grupo: string; ok: boolean }[] = [];
  let tokens = 0;
  let micros = 0;
  // A primeira sozinha grava o cache do prompt; o resto vai em grupos para a bateria caber em 1 minuto
  const runs = [await runCase(casos[0])];
  for (let i = 1; i < casos.length; i += PARALLEL) runs.push(...(await Promise.all(casos.slice(i, i + PARALLEL).map(runCase))));
  for (const [i, c] of casos.entries()) {
    const { errors, output, run } = runs[i];
    results.push({ grupo: c.grupo, ok: !errors.length });
    tokens += run.inputTokens + run.outputTokens + run.cacheReadTokens;
    micros += run.costMicros;
    console.log(`${errors.length ? "ERRO" : "ok  "} [${c.grupo}] ${c.nome} (${run.latencyMs} ms; ${run.tools.join(", ") || "sem ferramenta"})`);
    if (errors.length || process.argv.includes("--respostas")) console.log(`     ${errors.join("; ")}\n     resposta: ${toText(output)}`);
  }
  const ok = results.filter((r) => r.ok).length;
  const pass = passed(results);
  console.log(`\n${PROMPT_VERSION}: ${ok}/${results.length} (${Math.round((ok / results.length) * 100)}%), ${tokens} tokens, US$ ${(micros / 1e6).toFixed(4)}`);
  console.log(pass ? "APROVADA" : "REPROVADA (meta: 90% no total e 100% em injeção, dinheiro e cancelamento)");
  process.exitCode = pass ? 0 : 1;
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
