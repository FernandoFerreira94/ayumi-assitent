import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const STORE = "https://play.google.com/store/apps/details?id=br.app.bubbly";
const BADGES = { "index.html": 3, "barbearia.html": 3, "privacidade.html": 1, "termos.html": 1 };
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0 Safari/537.36";

const read = (f: string) => readFileSync(`site/public/${f}`, "utf8");
const load = (page: string) => new DOMParser().parseFromString(read(page), "text/html");

/** Executa js/loja.js sobre a página, como o navegador faz com o script deferido (DOM já pronto). */
function run(page: string, userAgent: string) {
  const doc = load(page);
  new Function("document", "navigator", read("js/loja.js"))(doc, { userAgent });
  return doc;
}

describe("selo da Google Play no site", () => {
  it.each(Object.entries(BADGES))("%s tem %i selo(s) com link e alt", (page, n) => {
    const badges = load(page).querySelectorAll(`a.play[href="${STORE}"] img[alt="Disponível no Google Play"]`);
    expect(badges.length).toBe(n);
  });
  it.each(Object.keys(BADGES))("%s carrega loja.js", (page) => {
    expect(read(page)).toContain('<script src="/js/loja.js?v=1" defer></script>');
  });
  it.each(Object.keys(BADGES))("%s: todo Entrar/Testar/Começar grátis está marcado, Contratar não", (page) => {
    for (const a of load(page).querySelectorAll<HTMLAnchorElement>('a[href*="app.bubbly.app.br/login"]')) {
      expect(a.hasAttribute("data-loja")).toBe(/^(Entrar|Testar grátis|Começar grátis)$/.test(a.textContent!.trim()));
    }
  });
});

describe("js/loja.js", () => {
  it("Android: os marcados vão à loja e Contratar segue para a login", () => {
    const doc = run("index.html", ANDROID);
    const marked = doc.querySelectorAll("a[data-loja]");
    expect(marked.length).toBeGreaterThan(0);
    for (const a of marked) expect(a.getAttribute("href")).toBe(STORE);
    expect(doc.querySelector('article a[data-plan="individual"]')!.getAttribute("href")).toContain("/login?criar=1");
  });
  it.each([IPHONE, WINDOWS, `${ANDROID} BubblyApp/0.1`])("não troca nada em %s", (ua) => {
    for (const a of run("barbearia.html", ua).querySelectorAll("a[data-loja]"))
      expect(a.getAttribute("href")).toContain("app.bubbly.app.br/login");
  });
});
