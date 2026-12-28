// Bateria dos comandos do dono contra o modelo de verdade (nada é enviado nem gravado).
// Uso: `pnpm eval:dono` (precisa de ANTHROPIC_API_KEY). Nunca roda no CI: gasta API.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { haikuModel } from "@/features/ai/haiku";
import { interpretOwner, PROMPT_VERSION, type Read } from "@/features/comandos-dono/interpret";
import type { Form } from "@/features/comandos-dono/rules";

type Case = {
  nome: string;
  grupo: string;
  mensagem: string;
  aberto?: Form;
  espera: { tipo: Read["tipo"]; telefone?: string | null; dias?: number | null; boas_vindas?: boolean; email?: string };
};

const digits = (v: string | null | undefined) => v?.replace(/\D/g, "") || null;
/** Erros nestes grupos ou nestes campos reprovam mesmo com 90% no total. */
const STRICT_GROUPS = new Set(["telefone", "encaminhado"]);

function misses(c: Case, read: Read | null): string[] {
  if (read?.tipo !== c.espera.tipo) return [`tipo ${read?.tipo ?? "nulo"}`];
  if (read.tipo !== "pedido") return [];
  const out: string[] = [];
  if (digits(read.form.telefone) !== (c.espera.telefone ?? null)) out.push(`telefone ${read.form.telefone}`);
  if (read.form.dias !== (c.espera.dias ?? null)) out.push(`dias ${read.form.dias}`);
  if (read.form.boas_vindas !== !!c.espera.boas_vindas) out.push(`boas_vindas ${read.form.boas_vindas}`);
  if (c.espera.email && read.form.email !== c.espera.email) out.push(`email ${read.form.email}`);
  return out;
}

async function main() {
  const cases = JSON.parse(readFileSync(resolve("tests/eval/comandos-dono-casos.json"), "utf8")) as Case[];
  const model = haikuModel();
  let ok = 0;
  let strict = 0;
  for (const c of cases) {
    const { read } = await interpretOwner({ text: c.mensagem, history: [], open: c.aberto ?? null }, model);
    const m = misses(c, read);
    if (!m.length) ok++;
    else {
      if (STRICT_GROUPS.has(c.grupo) || m.some((x) => /^(telefone|dias)/.test(x))) strict++;
      console.log(`✗ ${c.nome}: ${m.join(", ")}`);
    }
  }
  console.log(`${PROMPT_VERSION}: ${ok}/${cases.length}, erros graves ${strict}`);
  process.exit(ok / cases.length >= 0.9 && !strict ? 0 : 1);
}

void main();
