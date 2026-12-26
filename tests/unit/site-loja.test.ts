import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gerar } from "../../scripts/site-paginas.mjs";

const STORE = "https://play.google.com/store/apps/details?id=br.app.bubbly";
const PAGES = ["index.html", "barbearia.html", "privacidade.html", "termos.html"];
const SALES = ["index.html", "barbearia.html"];

const read = (f: string) => readFileSync(`site/public/${f}`, "utf8");
const load = (page: string) => new DOMParser().parseFromString(read(page), "text/html");

// Decisão de 22/12: o selo fica "escondidinho" no rodapé. Entrar e Testar grátis seguem para a login,
// que no Android mostra "Baixe o Bubbly" (StoreGate).
describe("selo da Google Play no site", () => {
  it.each(PAGES)("%s tem um só selo, dentro do rodapé, com link e alt", (page) => {
    const doc = load(page);
    expect(doc.querySelectorAll(`a.play[href="${STORE}"] img[alt="Disponível no Google Play"]`).length).toBe(1);
    expect(doc.querySelectorAll("footer a.play").length).toBe(1);
    expect(doc.querySelectorAll("a.play").length).toBe(1);
  });
  it.each(SALES)("%s: nem o topo nem a chamada final têm o selo", (page) => {
    const doc = load(page);
    expect(doc.querySelectorAll("#hero .play, .ctas .play").length).toBe(0);
    expect(doc.querySelectorAll("#fim .play").length).toBe(0);
  });
  it.each(SALES)("%s: o topo tem só Testar grátis (ou Começar grátis) e o botão de vídeo, como na main", (page) => {
    expect(load(page).querySelectorAll(".ctas > *").length).toBe(2);
  });
});

describe("selo da App Store no site, pela chave", () => {
  const APPLE = "https://apps.apple.com/br/app/id6851317208";
  const paginas = (live: boolean) =>
    [...(gerar(live) as Map<string, string>)].filter(([f]) => f.endsWith(".html"));

  it("ligada, uma rodada do gerador põe o selo no rodapé das 13 páginas, antes do Google Play", () => {
    const geradas = paginas(true);
    expect(geradas.length).toBe(13);
    for (const [f, html] of geradas) {
      const doc = new DOMParser().parseFromString(html, "text/html");
      expect(doc.querySelectorAll("a.apple").length, f).toBe(1);
      const apple = doc.querySelector(`footer a.apple[href="${APPLE}"][target="_blank"]`);
      expect(apple?.querySelector('img[alt="Baixar na App Store"]'), f).toBeTruthy();
      expect(apple!.nextElementSibling!.matches("a.play"), f).toBe(true);
      expect(doc.querySelectorAll("a.play").length, f).toBe(1);
    }
  });
  it("desligada, nenhuma página tem o selo", () => {
    const geradas = paginas(false);
    expect(geradas.length).toBe(13);
    for (const [f, html] of geradas) expect(html, f).not.toContain('class="apple"');
  });
});

describe("links para a login", () => {
  it.each(PAGES)("%s: nenhum Entrar, Testar ou Contratar aponta para a loja", (page) => {
    const doc = load(page);
    for (const a of doc.querySelectorAll<HTMLAnchorElement>('a[href*="app.bubbly.app.br/login"]'))
      expect(a.getAttribute("href")).not.toContain("play.google.com");
    expect(doc.querySelectorAll("a[data-loja]").length).toBe(0);
  });
  it.each(PAGES)("%s não carrega loja.js", (page) => {
    expect(read(page)).not.toContain("loja.js");
  });
  it("o script loja.js não existe mais", () => {
    expect(existsSync("site/public/js/loja.js")).toBe(false);
  });
});

describe("Contratar abre a página de pagamento", () => {
  it.each(SALES)("%s: nenhum data-base leva à login; todos levam a /assinar", (page) => {
    const seg = page === "barbearia.html" ? "&seg=barbearia" : "";
    const bases = [...load(page).querySelectorAll("a[data-base]")].map((a) => a.getAttribute("data-base"));
    expect(bases.length).toBeGreaterThan(0);
    for (const b of bases) {
      expect(b).not.toContain("/login");
      expect(b).toBe(`https://app.bubbly.app.br/assinar?de=site${seg}`);
    }
  });
  it.each(SALES)("%s: Testar grátis e Entrar seguem na login", (page) => {
    const links = [...load(page).querySelectorAll("a")].filter((a) =>
      /^(Testar grátis|Entrar)$/.test(a.textContent!.trim()),
    );
    expect(links.length).toBeGreaterThan(0);
    for (const a of links) expect(a.getAttribute("href")).toMatch(/^https:\/\/app\.bubbly\.app\.br\/login(\?seg=barbearia)?$/);
  });
});

describe("o topo não leva sobra do selo", () => {
  it("home.css não tem a regra que reduzia a Bolha", () => {
    const css = read("css/home.css");
    expect(css).not.toContain("Google Play");
    expect(css).not.toMatch(/#hero:has\(#bw\)/);
  });
  it("site.css não tem regra do selo nos botões do topo", () => {
    expect(read("css/site.css")).not.toContain(".ctas .play");
  });
});
