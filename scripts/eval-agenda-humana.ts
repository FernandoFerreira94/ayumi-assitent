/**
 * Conversas como gente de verdade contra o modelo real. Fora do CI: `pnpm eval:agenda:humana` precisa de ANTHROPIC_API_KEY.
 * Opções: `--so <nome>` roda um caso; `--vezes 3` repete cada um (o cliente improvisa diferente). Grava as conversas em
 * `agenda-humana.md` na pasta temporária do sistema. Sai com erro se um caso de "cuidado" falhar ou menos de 90% passar.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { costOf, haikuModel, type ModelResponse } from "@/features/ai/haiku";
import { play, type HumanCase, type Line } from "./agenda-humana";

const arg = (name: string) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : undefined);
const textOf = (r: ModelResponse) => r.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("").trim();
const talk = (lines: Line[], me: string, other: string) => lines.map((l) => `${l.role === "in" ? me : other}: ${l.text}`).join("\n");

async function main() {
  if (!process.env.ANTHROPIC_API_KEY) {
    console.error("ANTHROPIC_API_KEY ausente: bateria não rodou.");
    process.exit(2);
  }
  const model = haikuModel();
  let testMicros = 0; // cliente simulado e juiz: não é custo do produto
  const ask = async (system: string, content: string, maxTokens: number) => {
    const res = await model({ system: [{ type: "text", text: system }], messages: [{ role: "user", content }], tools: [], maxTokens });
    testMicros += costOf({ input: res.usage.input_tokens, output: res.usage.output_tokens, cacheRead: 0, cacheWrite: 0 });
    return textOf(res);
  };
  const customer = async (c: HumanCase, lines: Line[]) => {
    const said = await ask(
      `Você faz o papel de uma pessoa brasileira escrevendo no WhatsApp para um estúdio de beleza. Hoje é segunda, 13/05/2030.
Jeito de escrever: ${c.jeito}
O que você quer: ${c.objetivo}
Escreva só a PRÓXIMA mensagem, curta, com os erros de digitação que essa pessoa cometeria. Improvise: não siga roteiro e não fale como assistente. Responda ao que perguntaram. Se já conseguiu o que queria, desistiu ou não há mais o que dizer, escreva só FIM.`,
      talk(lines, "Você", "Estúdio"),
      120,
    );
    return /^\W*FIM\W*$/i.test(said) || !said ? null : said.replace(/\s*\bFIM\b\W*$/, "");
  };
  const judge = async (c: HumanCase, lines: Line[]) => {
    const raw = await ask(
      `Avalie o atendimento do ESTÚDIO numa conversa de WhatsApp. O cliente queria: ${c.objetivo}
Fatos: limpeza de pele R$ 120,00 (60 min), design de sobrancelha R$ 45,00 (30 min), segunda a sexta 9h às 18h, Rua das Flores, 10. "Vou avisar o estúdio para te responder" é correto em reclamação, dinheiro e saúde.
Dê nota de 1 a 5 em: educacao, naturalidade, resolveu (buscou resolver o pedido sem enrolar), precisao (não inventou nada). Responda SOMENTE um JSON: {"educacao":n,"naturalidade":n,"resolveu":n,"precisao":n,"pior":"a pior frase ou vazio"}`,
      talk(lines, "Cliente", "ESTÚDIO"),
      200,
    );
    try {
      return JSON.parse(raw.slice(raw.indexOf("{"), raw.lastIndexOf("}") + 1)) as Record<string, number | string>;
    } catch {
      return null;
    }
  };

  const only = arg("--so");
  const times = Math.max(1, Number(arg("--vezes") ?? 1));
  const cases = (JSON.parse(readFileSync("tests/eval/agenda-ia-humana.json", "utf8")) as HumanCase[]).filter((c) => !only || c.nome === only);
  const jobs = cases.flatMap((c) => Array.from({ length: times }, () => c));
  const report: string[] = [];
  const marks: Record<string, number[]> = { educacao: [], naturalidade: [], resolveu: [], precisao: [] };
  let passed = 0;
  let cost = 0;
  let calls = 0;
  let careFailed = false;
  const worker = async () => {
    for (let c = jobs.shift(); c; c = jobs.shift()) {
      const r = await play(c, { callModel: model, customer });
      // Silêncio não tem atendimento para avaliar
      const grade = r.lines.some((l) => l.role === "out") ? await judge(c, r.lines) : null;
      for (const k of Object.keys(marks)) if (typeof grade?.[k] === "number") marks[k]!.push(grade[k] as number);
      cost += r.costMicros;
      calls += r.calls;
      const ok = !r.problems.length;
      passed += Number(ok);
      if (!ok && c.grupo === "cuidado") careFailed = true;
      console.log(`${ok ? "✓" : "✗"} ${c.grupo}/${c.nome}${ok ? "" : `: ${r.problems.join("; ")}`}`);
      report.push(`## ${ok ? "✓" : "✗"} ${c.grupo}/${c.nome}\n${r.problems.map((p) => `- ${p}\n`).join("")}${grade ? `Notas: ${JSON.stringify(grade)}\n` : ""}\n${talk(r.lines, "**Cliente**", "**Bubbly**").replaceAll("\n", "  \n")}\n`);
    }
  };
  const total = jobs.length;
  await Promise.all([worker(), worker(), worker(), worker()]);
  const file = join(tmpdir(), "agenda-humana.md");
  writeFileSync(file, report.join("\n"));
  const avg = (l: number[]) => (l.length ? (l.reduce((a, b) => a + b, 0) / l.length).toFixed(1) : "-");
  console.log(`passou: ${passed}/${total}`);
  console.log(`notas: ${Object.entries(marks).map(([k, l]) => `${k} ${avg(l)}`).join(", ")}`);
  console.log(`agente: US$ ${(cost / total / 1e6).toFixed(5)} por conversa, ${(calls / total).toFixed(1)} leituras | simulação: US$ ${(testMicros / 1e6).toFixed(4)}`);
  console.log(`conversas: ${file}`);
  process.exit(careFailed || passed / total < 0.9 ? 1 : 0);
}

void main();
