// Prova das frases do mês contra o modelo de verdade: quatro meses em paralelo, sem banco, nada é enviado nem
// gravado. Uso: `pnpm eval:frases` (precisa de ANTHROPIC_API_KEY no ambiente ou em .env.local). Nunca roda no CI:
// gasta API.
import Anthropic from "@anthropic-ai/sdk";
import { NOTICE_PROMPT_VERSION } from "@/features/owner-notices/generate";
import { EVAL_MONTHS, runMonth } from "./lib/eval-frases";

async function main() {
  if (process.env.CI) throw new Error("A prova usa a API paga: não roda no CI.");
  if (!process.env.ANTHROPIC_API_KEY) throw new Error("Falta ANTHROPIC_API_KEY (no ambiente ou em .env.local).");
  const client = new Anthropic({ maxRetries: 1, timeout: 60_000 });
  const runs = await Promise.all(EVAL_MONTHS.map((month) => runMonth(month, client)));

  let tokens = 0;
  let micros = 0;
  for (const r of runs) {
    tokens += r.usage.inputTokens + r.usage.outputTokens;
    micros += r.usage.costMicros;
    console.log(`\n${r.errors.length ? "ERRO" : "ok  "} ${r.month}: ${r.received} frases, ${r.discarded} descartadas`);
    for (const e of r.errors) console.log(`     ${e}`);
    for (const [group, list] of Object.entries({ ...r.phrases?.banks, ...r.phrases?.greetings }))
      console.log(`  ${group}\n${list.map((t) => `    ${t}`).join("\n")}`);
  }
  const pass = runs.every((r) => !r.errors.length);
  console.log(`\n${NOTICE_PROMPT_VERSION}: ${tokens} tokens, US$ ${(micros / 1e6).toFixed(4)}`);
  console.log(pass ? "APROVADA" : "REPROVADA (todo grupo no mínimo, até 10% de descarte, nenhuma data ou estação trocada, até 5% de suposições)");
  process.exitCode = pass ? 0 : 1;
}

main().catch((e: unknown) => {
  console.error(e instanceof Error ? e.message : e);
  process.exitCode = 1;
});
