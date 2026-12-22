// @vitest-environment node
// Trava o tamanho dos textos que toda tarefa lê, para a ficha não voltar a virar diário.
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const raiz = resolve(__dirname, "../..");
const MODULOS = "docs/modulos";
const EXCECOES_KB: Record<string, number> = { "bolha.md": 28, "assinatura.md": 25 };

function markdowns(pasta: string): string[] {
  return readdirSync(join(raiz, pasta), { withFileTypes: true }).flatMap((e) => {
    const caminho = `${pasta}/${e.name}`;
    if (e.isDirectory()) return markdowns(caminho);
    return e.name.endsWith(".md") ? [caminho] : [];
  });
}

const temSubpasta = (ficha: string) => existsSync(join(raiz, MODULOS, ficha.replace(/\.md$/, "")));
const fichas = readdirSync(join(raiz, MODULOS)).filter((f) => f.endsWith(".md") && f !== "README.md");

function cabe(arquivo: string, limiteKb: number) {
  const kb = statSync(join(raiz, arquivo)).size / 1024;
  const nome = arquivo.replace(`${MODULOS}/`, "").split("/")[0].replace(/\.md$/, "");
  const destino = arquivo === "AGENTS.md" ? "docs/" : arquivo === `${MODULOS}/README.md` ? `${MODULOS}/_*.md` : `${MODULOS}/${nome}/`;
  expect(kb, `${arquivo} tem ${kb.toFixed(1)} KB (limite ${limiteKb} KB). Mova um assunto para ${destino}.`).toBeLessThanOrEqual(limiteKb);
}

describe("tamanho e links dos textos", () => {
  it("AGENTS.md até 8 KB", () => cabe("AGENTS.md", 8));

  it("mapa de módulos até 14 KB", () => cabe(`${MODULOS}/README.md`, 14));

  it("ficha com subpasta até 10 KB", () => {
    for (const f of fichas.filter((f) => temSubpasta(f) && !EXCECOES_KB[f])) cabe(`${MODULOS}/${f}`, 10);
  });

  it("demais fichas até 20 KB, com bolha 28 KB e assinatura 25 KB", () => {
    const comSubpasta = new Set(fichas.filter((f) => temSubpasta(f) && !EXCECOES_KB[f]).map((f) => `${MODULOS}/${f}`));
    for (const arquivo of markdowns(MODULOS)) {
      if (arquivo === `${MODULOS}/README.md` || comSubpasta.has(arquivo)) continue;
      cabe(arquivo, EXCECOES_KB[arquivo.replace(`${MODULOS}/`, "")] ?? 20);
    }
  });

  it("todo link relativo em AGENTS.md, docs/regras-ui.md e docs/modulos aponta para arquivo que existe", () => {
    const fontes = ["AGENTS.md", "docs/regras-ui.md", ...markdowns(MODULOS)].filter((f) => existsSync(join(raiz, f)));
    const quebrados = fontes.flatMap((fonte) =>
      [...readFileSync(join(raiz, fonte), "utf8").replace(/`[^`\n]*`/g, "").matchAll(/\]\(([^)\s]+)\)/g)]
        .map((m) => m[1])
        .filter((alvo) => !/^(https?:|mailto:|#|\/)/.test(alvo))
        .filter((alvo) => !existsSync(resolve(raiz, dirname(fonte), alvo.split("#")[0])))
        .map((alvo) => `${fonte} → ${alvo}`),
    );
    expect(quebrados).toEqual([]);
  });

  it("todo arquivo em docs/modulos/<modulo>/ tem link em docs/modulos/<modulo>.md", () => {
    const soltos = fichas.filter(temSubpasta).flatMap((ficha) => {
      const texto = readFileSync(join(raiz, MODULOS, ficha), "utf8");
      const pasta = ficha.replace(/\.md$/, "");
      return markdowns(`${MODULOS}/${pasta}`)
        .map((a) => a.replace(`${MODULOS}/`, ""))
        .filter((a) => !texto.includes(`](${a})`));
    });
    expect(soltos).toEqual([]);
  });
});

// Trava o mapa: funcionalidade ou job novo tem que entrar no índice que a IA lê antes do código.
describe("mapa do projeto completo", () => {
  const ler = (arquivo: string) => readFileSync(join(raiz, arquivo), "utf8");
  const features = readdirSync(join(raiz, "src/features"), { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => e.name);

  it("toda pasta de src/features aparece no README", () => {
    const mapa = ler(`${MODULOS}/README.md`);
    expect(features.filter((f) => !mapa.includes(`features/${f}\``))).toEqual([]);
  });

  it("toda pasta de src/features tem linha na matriz de ligações", () => {
    const ligacoes = ler(`${MODULOS}/_ligacoes.md`);
    expect(features.filter((f) => !new RegExp(`^\\| [^|]*\\b${f}\\b`, "m").test(ligacoes))).toEqual([]);
  });

  it("toda fila agendada do worker está na tabela de jobs", () => {
    const filas = [...ler("src/worker/index.ts").matchAll(/^const (\w*QUEUE) = "([\w-]+)"/gm)]
      .filter(([, nome]) => ler("src/worker/index.ts").includes(`boss.schedule(${nome},`))
      .map((m) => m[2]);
    const ligacoes = ler(`${MODULOS}/_ligacoes.md`);
    expect(filas.filter((f) => !ligacoes.includes(`| \`${f}\` |`))).toEqual([]);
  });
});
