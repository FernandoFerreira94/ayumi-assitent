/*
 * Gera as páginas novas do site (site/public/*.html) e css/mascotes.css a partir de site/src.
 *   pnpm site:paginas            grava os arquivos
 *   pnpm site:paginas --check    sai com 1 se algum arquivo gravado estiver diferente do gerado
 * O site é servido sem build: o HTML fica pronto no repositório, legível sem JavaScript.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { PROFISSOES } from "../site/src/conteudo.mjs";
import { paginaProfissao } from "../site/src/modelo.mjs";

/** Páginas geradas por este script, na ordem em que entram. Cresce a cada tarefa. */
export const PAGINAS = [{ slug: "unhas", tipo: "profissao", chave: "unhas" }];

/** Páginas que já existiam e continuam à mão: entram nas listas "Também tem Bubbly para". */
const ANTIGAS = [{ href: "/barbearia", nome: "Barbearia" }];

const MASCOTES = ["bolha", "franja", "cachos", "gatinho", "rabo", "topete", "polvo", "lenco", "barba"];

/** Cores de cada mascote: os blocos [data-mascot] do app, sem inventar nenhum valor. */
function cssMascotes() {
  const app = readFileSync("src/components/brand/mascot-themes.css", "utf8");
  const blocos = MASCOTES.map((id) => {
    const m = app.match(new RegExp(`\\[data-mascot="${id}"\\]\\s*\\{[^}]*\\}`));
    if (!m) throw new Error(`src/components/brand/mascot-themes.css: sem bloco para ${id}`);
    return m[0];
  });
  return `/* Gerado por scripts/site-paginas.mjs a partir de src/components/brand/mascot-themes.css. Não edite. */\n${blocos.join("\n")}\n`;
}

/** @returns {Map<string, string>} caminho no repositório → conteúdo */
export function gerar() {
  const saida = new Map();
  const ja = [...PAGINAS.map((p) => ({ href: `/${p.slug}`, nome: PROFISSOES[p.chave]?.nome })), ...ANTIGAS];
  for (const p of PAGINAS) {
    const outras = ja.filter((o) => o.href !== `/${p.slug}`);
    saida.set(`site/public/${p.slug}.html`, paginaProfissao(PROFISSOES[p.chave], outras));
  }
  saida.set("site/public/css/mascotes.css", cssMascotes());
  return saida;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const saida = gerar();
  if (process.argv.includes("--check")) {
    const velhos = [...saida].filter(([f, c]) => {
      try {
        return readFileSync(f, "utf8") !== c;
      } catch {
        return true;
      }
    });
    if (velhos.length) {
      console.error(`Fora de dia: ${velhos.map(([f]) => f).join(", ")}. Rode pnpm site:paginas`);
      process.exit(1);
    }
    console.log("páginas em dia");
  } else {
    for (const [f, c] of saida) {
      writeFileSync(f, c);
      console.log(`${f} (${c.length} bytes)`);
    }
  }
}
