/*
 * Gera as páginas novas do site (site/public/*.html) e css/mascotes.css a partir de site/src.
 *   pnpm site:paginas            grava os arquivos
 *   pnpm site:paginas --check    sai com 1 se algum arquivo gravado estiver diferente do gerado
 * O site é servido sem build: o HTML fica pronto no repositório, legível sem JavaScript.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { EQUIPES, FUNCOES, ORDEM, PROFISSOES } from "../site/src/conteudo.mjs";
import { menuBotoes, menuPaineis, parteBarbearia, parteFuncoes, parteProfissoes, paginaEquipes, paginaFuncao, paginaProfissao } from "../site/src/modelo.mjs";

/** Final de linha não conta: o checkout no Windows (autocrlf) troca LF por CRLF só no arquivo de trabalho. */
export const lf = (texto) => texto.replace(/\r\n/g, "\n");

/** Páginas geradas por este script, na ordem em que entram. Cresce a cada tarefa. */
export const PAGINAS = [
  { slug: "unhas", tipo: "profissao", chave: "unhas" },
  { slug: "cabelo", tipo: "profissao", chave: "cabelo" },
  { slug: "cilios-e-sobrancelhas", tipo: "profissao", chave: "cilios" },
  { slug: "estetica", tipo: "profissao", chave: "estetica" },
  { slug: "agendamento-online", tipo: "funcao", chave: "agendamento-online" },
  { slug: "lembretes-whatsapp", tipo: "funcao", chave: "lembretes" },
  { slug: "sinal-e-pacotes", tipo: "funcao", chave: "sinal-e-pacotes" },
  { slug: "financeiro-e-estoque", tipo: "funcao", chave: "financeiro-e-estoque" },
  { slug: "equipes", tipo: "equipes", chave: "equipes" },
];

/** Páginas que já existiam e continuam à mão: entram nas listas "Também tem Bubbly para". */
const ANTIGAS = { barbearia: { href: "/barbearia", nome: "Barbearia", mascote: "topete" } };

/** "Também tem Bubbly para": as profissões na ordem do menu (a barbearia é a página de antes) e Equipes. */
const profissoesEEquipes = () => [
  ...ORDEM.map((k) => (ANTIGAS[k] ?? { href: `/${PROFISSOES[k].slug}`, nome: PROFISSOES[k].nome, mascote: PROFISSOES[k].mascote })),
  { href: "/equipes", nome: EQUIPES.nome, mascote: EQUIPES.mascote },
];

const SITEMAP = [
  ["", "monthly", "1.0"],
  ["barbearia", "monthly", "0.8"],
  ...PAGINAS.map((p) => [p.slug, "monthly", "0.7"]),
  ["privacidade", "yearly", "0.4"],
  ["termos", "yearly", "0.4"],
];
const sitemap = () =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${SITEMAP.map(([p, f, q]) => `  <url><loc>https://bubbly.app.br/${p}</loc><changefreq>${f}</changefreq><priority>${q}</priority></url>`).join("\n")}\n</urlset>\n`;

const MASCOTES = ["bolha", "franja", "cachos", "gatinho", "rabo", "topete", "polvo", "lenco", "barba"];

/** Cores de cada mascote: os blocos [data-mascot] do app, sem inventar nenhum valor. */
function cssMascotes() {
  const app = lf(readFileSync("src/components/brand/mascot-themes.css", "utf8"));
  const blocos = MASCOTES.map((id) => {
    const m = app.match(new RegExp(`\\[data-mascot="${id}"\\]\\s*\\{[^}]*\\}`));
    if (!m) throw new Error(`src/components/brand/mascot-themes.css: sem bloco para ${id}`);
    return m[0];
  });
  return `/* Gerado por scripts/site-paginas.mjs a partir de src/components/brand/mascot-themes.css. Não edite. */\n${blocos.join("\n")}\n`;
}

/** Páginas escritas à mão que ganham o menu: o gerador só troca o que está entre as marcas. */
const COM_MENU = [["index", "index"], ["barbearia", "barbearia"]];
/** Páginas à mão sem menu: só o selo da App Store é gerado. */
const SO_SELO = ["privacidade", "termos"];

const APP_STORE = JSON.parse(readFileSync("src/features/install/app-store.json", "utf8"));
const SELO_APPLE = `<a class="apple" href="${APP_STORE.url}" target="_blank" rel="noopener"><img src="/app-store-pt-br.svg" alt="Baixar na App Store" width="120" height="40" loading="lazy"></a>`;
/** Seções novas dessas páginas: só o que está entre as marcas <!--parte:…--> é gerado. */
const PARTES = { index: [["parte:profissoes", parteProfissoes], ["parte:funcoes", parteFuncoes]], barbearia: [["parte:barbearia", parteBarbearia]] };

/** Troca o miolo de `<!--nome-->…<!--/nome-->`. Sem as marcas, falha alto: a página deixou de ter o menu. */
function entreMarcas(html, nome, miolo, arquivo) {
  const re = new RegExp(`<!--${nome}-->[\\s\\S]*?<!--/${nome}-->`);
  if (!re.test(html)) throw new Error(`${arquivo}: faltam as marcas <!--${nome}-->…<!--/${nome}-->`);
  return html.replace(re, () => miolo);
}

/** @returns {Map<string, string>} caminho no repositório → conteúdo */
export function gerar(live = APP_STORE.live) {
  const saida = new Map();
  for (const p of PAGINAS) {
    const outras = profissoesEEquipes().filter((o) => o.href !== `/${p.slug}`);
    const html =
      p.tipo === "profissao" ? paginaProfissao(PROFISSOES[p.chave], outras)
      : p.tipo === "funcao" ? paginaFuncao(FUNCOES[p.chave], outras)
      : paginaEquipes(EQUIPES, outras);
    saida.set(`site/public/${p.slug}.html`, html);
  }
  for (const [arq, atual] of COM_MENU) {
    const f = `site/public/${arq}.html`;
    let html = lf(readFileSync(f, "utf8"));
    html = entreMarcas(html, "menu-botoes", menuBotoes(), f);
    html = entreMarcas(html, "menu-paineis", menuPaineis(atual), f);
    for (const [nome, fazer] of PARTES[arq]) html = entreMarcas(html, nome, `<!--${nome}-->\n${fazer()}\n<!--/${nome}-->`, f);
    saida.set(f, html);
  }
  for (const arq of SO_SELO) saida.set(`site/public/${arq}.html`, lf(readFileSync(`site/public/${arq}.html`, "utf8")));
  // Depois de montar: o rodapé das geradas é recortado do index.html do disco, que pode estar com a chave antiga.
  for (const [f, html] of saida)
    saida.set(f, entreMarcas(html, "selo-apple", `<!--selo-apple-->${live ? SELO_APPLE : ""}<!--/selo-apple-->`, f));
  saida.set("site/public/sitemap.xml", sitemap());
  saida.set("site/public/css/mascotes.css", cssMascotes());
  return saida;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const saida = gerar();
  if (process.argv.includes("--check")) {
    const velhos = [...saida].filter(([f, c]) => {
      try {
        return lf(readFileSync(f, "utf8")) !== c;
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
