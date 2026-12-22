import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { gerar, PAGINAS } from "../../scripts/site-paginas.mjs";

const slugs = ["barbearia", ...(PAGINAS as { slug: string }[]).map((p) => p.slug)];
const doc = (html: string) => new DOMParser().parseFromString(html, "text/html");

// Links de seção que o topo de cada página antiga já tinha, na ordem. O menu só acrescenta; não tira nem reordena.
const ANTIGAS: [string, string[]][] = [
  ["index", ["#dia", "#passos", "#recursos", "#reels", "#planos"]],
  ["barbearia", ["#passos", "#recursos", "#reels", "#planos", "#duvidas"]],
];

describe.each(ANTIGAS)("/%s.html", (nome, ancoras) => {
  const d = doc(readFileSync(`site/public/${nome}.html`, "utf8"));
  it("mantém os links de seção na mesma ordem", () => {
    expect([...d.querySelectorAll(".seg-nav a")].map((a) => a.getAttribute("href"))).toEqual(ancoras);
  });
  it("tem os botões Para quem e O que faz no topo", () => {
    expect([...d.querySelectorAll(".seg-nav button")].map((b) => b.textContent!.trim())).toEqual(["Para quem", "O que faz"]);
  });
  it("o painel leva a todas as páginas de profissão e função", () => {
    for (const s of slugs) expect(d.querySelector(`.mn-pop a[href="/${s}"]`), s).not.toBeNull();
  });
  it("carrega o css e o js do menu", () => {
    expect(d.querySelector('link[href^="/css/menu.css"]')).not.toBeNull();
    expect(d.querySelector('script[src^="/js/menu.js"]')).not.toBeNull();
  });
});

describe.each(PAGINAS as { slug: string }[])("/$slug", ({ slug }) => {
  const d = doc(gerar().get(`site/public/${slug}.html`)!);
  it("usa o mesmo topo do início, com o menu", () => {
    expect([...d.querySelectorAll(".seg-nav a")].map((a) => a.getAttribute("href"))).toEqual(["/#dia", "/#passos", "/#recursos", "/#reels", "/#planos"]);
    expect([...d.querySelectorAll(".seg-nav button")].map((b) => b.textContent!.trim())).toEqual(["Para quem", "O que faz"]);
    for (const s of slugs) expect(d.querySelector(`.mn-pop a[href="/${s}"]`), s).not.toBeNull();
  });
  it("marca a própria página no menu", () => {
    expect(d.querySelectorAll(`.mn-pop a[href="/${slug}"][aria-current="page"]`).length).toBe(1);
  });
});

it("o menu não repete ids", () => {
  const d = doc(gerar().get("site/public/unhas.html")!);
  const ids = [...d.querySelectorAll("[id]")].map((e) => e.id);
  expect(new Set(ids).size).toBe(ids.length);
});
