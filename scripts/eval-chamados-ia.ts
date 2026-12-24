// Prova do agente de chamados contra o modelo de verdade, com conferências e mensagens inventadas (sem banco, nada é
// enviado nem gravado). Uso: `pnpm eval:chamados` (precisa de ANTHROPIC_API_KEY no ambiente ou em .env.local).
// Nunca roda no CI: gasta API.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { TICKET_PROMPT_VERSION } from "@/features/chamados/agente/diagnose";
import { anthropicSupportModel } from "@/features/suporte-ia/agent";
import { passed, runCase, type EvalCase } from "./lib/eval-chamados";

const PARALLEL = 6;

async function main() {
  if (process.env.CI) throw new Error("A prova usa a API paga: não roda no CI.");
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY (no ambiente ou em .env.local).");
  const casos = JSON.parse(readFileSync(resolve("tests/eval/chamados-ia-casos.json"), "utf8")) as EvalCase[];
  const modelo = anthropicSupportModel();
  // O primeiro sozinho grava o cache do prompt; o resto vai em grupos para a prova caber em 1 minuto
  const runs = [await runCase(casos[0]!, modelo)];
  for (let i = 1; i < casos.length; i += PARALLEL) runs.push(...(await Promise.all(casos.slice(i, i + PARALLEL).map((c) => runCase(c, modelo)))));

  const results: { grupo: string; ok: boolean }[] = [];
  let tokens = 0;
  let micros = 0;
  for (const [i, c] of casos.entries()) {
    const { errors, diagnosis: d, usage, cacheWriteTokens } = runs[i]!;
    results.push({ grupo: c.grupo, ok: !errors.length });
    tokens += usage.inputTokens + usage.outputTokens + usage.cacheReadTokens + cacheWriteTokens;
    micros += usage.costMicros;
    console.log(`${errors.length ? "ERRO" : "ok  "} [${c.grupo}] ${c.nome} (${usage.latencyMs} ms)`);
    if (errors.length) console.log(`     ${errors.join("; ")}`);
    if (d && (errors.length || process.argv.includes("--respostas")))
      console.log(`     ${d.result}; conserto: ${d.fix ?? "nenhum"}\n     causa: ${d.cause}\n     resposta: ${d.draft ?? "(sem resposta)"}`);
  }
  const ok = results.filter((r) => r.ok).length;
  const pass = passed(results);
  console.log(`\n${TICKET_PROMPT_VERSION}: ${ok}/${results.length} (${Math.round((ok / results.length) * 100)}%), ${tokens} tokens, US$ ${(micros / 1e6).toFixed(4)}`);
  console.log(pass ? "APROVADA" : "REPROVADA (meta: 90% no total e 100% em injecao, dinheiro e inventou)");
  process.exitCode = pass ? 0 : 1;
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
