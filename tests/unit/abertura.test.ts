import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { alvoDaAbertura, emRelacao, lugarDaCaixa, podeSeguir } from "@/components/brand/abertura";
import { splashGate } from "@/components/brand/Splash";

const caixa = (left: number, top: number, width: number, height: number) =>
  ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;

function alvo(c: DOMRect) {
  const el = document.createElement("div");
  el.setAttribute("data-abertura-alvo", "");
  el.getBoundingClientRect = () => c;
  document.body.append(el);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  delete document.documentElement.dataset.splash;
  delete document.documentElement.dataset.abertura;
  document.documentElement.removeAttribute("style");
  sessionStorage.clear();
});

describe("abertura do app", () => {
  it("o lugar do mascote é o pé dele, no meio", () => {
    expect(lugarDaCaixa(caixa(77, 250, 236, 236))).toEqual({ x: 195, y: 486, s: 1 });
  });

  it("o mascote da tela parte de cima do mascote do splash, na escala dos pais", () => {
    // Alvo com 118 px na tela, dentro de um pai que o encolhe pela metade
    expect(emRelacao(caixa(77, 250, 236, 236), caixa(136, 100, 118, 118), 0.5)).toEqual({ x: 0, y: 536, s: 2 });
  });

  it("escolhe o mascote que está à vista", () => {
    alvo(caixa(0, 0, 0, 0));
    const visivel = alvo(caixa(20, 60, 80, 80));
    expect(alvoDaAbertura()).toBe(visivel);
  });

  it("mascote fora da tela não recebe a abertura", () => {
    alvo(caixa(20, innerHeight + 10, 80, 80));
    expect(alvoDaAbertura()).toBeNull();
  });

  it("espera o começo da animação e a página, com limite", () => {
    expect(podeSeguir({ passou: 1000, alvo: true, carregando: false })).toBe(false);
    expect(podeSeguir({ passou: 2200, alvo: true, carregando: true })).toBe(true);
    expect(podeSeguir({ passou: 2200, alvo: false, carregando: true })).toBe(false);
    expect(podeSeguir({ passou: 2200, alvo: false, carregando: false })).toBe(true);
    expect(podeSeguir({ passou: 4200, alvo: false, carregando: true })).toBe(true);
  });

  describe("antes de pintar", () => {
    const html = document.documentElement;
    const roda = () => {
      delete html.dataset.splash;
      delete html.dataset.abertura;
      new Function(splashGate)();
    };
    beforeEach(() => {
      vi.useFakeTimers();
      Object.defineProperty(navigator, "webdriver", { value: false, configurable: true });
    });
    afterEach(() => vi.useRealTimers());

    it("segura a primeira tela quando a abertura vai passar", () => {
      roda();
      expect(html.dataset.abertura).toBe("");
      expect(html.dataset.splash).toBeUndefined();
    });

    it("não repete depois que ela terminou", () => {
      sessionStorage.setItem("mimo-splash", "1");
      roda();
      expect(html.dataset.splash).toBe("off");
      expect(html.dataset.abertura).toBeUndefined();
    });

    it("página nova no meio da abertura continua de onde estava", () => {
      roda();
      vi.advanceTimersByTime(700);
      roda();
      expect(html.dataset.abertura).toBe("");
      expect(html.style.getPropertyValue("--splash-ja")).toBe("-700ms");
      vi.advanceTimersByTime(5000);
      roda();
      expect(html.dataset.splash).toBe("off");
    });

    it("sem o React, a tela não fica presa", () => {
      roda();
      vi.advanceTimersByTime(8000);
      expect(html.dataset.abertura).toBeUndefined();
    });
  });
});
