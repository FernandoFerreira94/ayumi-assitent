import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync("site/public/index.html", "utf8");
const doc = new DOMParser().parseFromString(html, "text/html");

describe("/ (início)", () => {
  it("tudo de hoje no lugar, com as novas no meio", () => {
    expect([...doc.querySelectorAll("main > section")].map((s) => s.id)).toEqual(
      ["hero", "profissoes", "texto", "dia", "passos", "recursos", "funcoes", "reels", "planos", "duvidas", "sobre", "fim"],
    );
  });
  it("continua com um h1 só, o de hoje", () => {
    expect([...doc.querySelectorAll("h1")].map((h) => h.textContent)).toEqual(["A Bubbly lembra. Você só atende."]);
  });
  it("as animações de hoje continuam", () => {
    for (const id of ["fx", "bw", "spin", "ph", "cap", "feed", "mini", "week", "be"]) expect(doc.getElementById(id), id).not.toBeNull();
    for (const s of ["gsap.min", "ScrollTrigger.min", "lenis.min", "bolha", "planos", "stories"]) expect(html).toContain(`src="/js/${s}.js`);
  });
  it("seis mascotes levam às seis páginas", () => {
    expect([...doc.querySelectorAll("#profissoes a[data-mascot]")].map((a) => a.getAttribute("href"))).toEqual(
      ["/unhas", "/cabelo", "/cilios-e-sobrancelhas", "/estetica", "/barbearia", "/equipes"],
    );
  });
  it("carrega o 3D e o movimento depois do script da página", () => {
    const i = (s: string) => html.indexOf(`src="/js/${s}.js`);
    expect(i("lugar3d")).toBeGreaterThan(i("bolha"));
    expect(i("paginas")).toBeGreaterThan(i("lugar3d"));
    expect(html).toContain("/css/paginas.css");
  });
  it("as funções são legíveis sem JavaScript", () => {
    expect(doc.querySelectorAll("#funcoes h3").length).toBe(4);
  });
});
