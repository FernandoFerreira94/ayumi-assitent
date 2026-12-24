import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const html = readFileSync("site/public/index.html", "utf8");
const script = readFileSync("site/public/js/menu.js", "utf8");

/** Monta o topo do site e roda o menu.js; `mouse` diz se o aparelho tem mouse. */
function montar(mouse: boolean) {
  const pagina = new DOMParser().parseFromString(html, "text/html");
  document.body.innerHTML = [".top", ".mn-pop", ".mn-burger", ".mn-full"].map((s) => pagina.querySelector(s)!.outerHTML).join("");
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: mouse && q.includes("hover:hover"), addEventListener() {} }));
  new Function(script)();
  const botao = (chave: string) => document.querySelector<HTMLButtonElement>(`.mn-b[data-p="${chave}"]`)!;
  return { quem: botao("pro"), faz: botao("res") };
}
const entrar = (el: Element) => el.dispatchEvent(new MouseEvent("mouseenter"));
const aberto = (el: Element) => el.getAttribute("aria-expanded") === "true";

describe("menu do topo do site: abrir e fechar", () => {
  beforeEach(() => vi.unstubAllGlobals());

  it("com mouse, clicar logo depois de passar por cima mantém o painel aberto", () => {
    const { quem } = montar(true);
    entrar(quem);
    quem.click();
    expect(aberto(quem)).toBe(true);
    expect(document.querySelector(".mn-pop")!.classList.contains("on")).toBe(true);
  });

  it("com mouse, o clique seguinte fecha", () => {
    const { quem } = montar(true);
    entrar(quem);
    quem.click();
    quem.click();
    expect(aberto(quem)).toBe(false);
  });

  it("voltar o mouse ao botão já clicado não pede um clique a mais para fechar", () => {
    const { quem } = montar(true);
    entrar(quem);
    quem.click();
    entrar(quem);
    quem.click();
    expect(aberto(quem)).toBe(false);
  });

  it("passar para o outro botão troca o painel, e o clique mantém", () => {
    const { quem, faz } = montar(true);
    entrar(quem);
    quem.click();
    entrar(faz);
    faz.click();
    expect([aberto(quem), aberto(faz)]).toEqual([false, true]);
  });

  it("no toque, um toque abre e o outro fecha", () => {
    const { quem } = montar(false);
    entrar(quem);
    quem.click();
    expect(aberto(quem)).toBe(true);
    quem.click();
    expect(aberto(quem)).toBe(false);
  });
});
