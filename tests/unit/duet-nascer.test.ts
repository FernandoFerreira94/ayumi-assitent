import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { atributosDeNascer, origemDoToque, vigiarToques } from "@/features/duet/nascer";

const caixa = (el: HTMLElement, top: number, height: number) => {
  el.getBoundingClientRect = () => ({ top, height, left: 16, right: 359, width: 343, bottom: top + height, x: 16, y: top }) as DOMRect;
};
const tocar = (el: HTMLElement) => el.dispatchEvent(new Event("pointerdown", { bubbles: true }));
let parar: () => void;
let botao: HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers();
  Object.assign(window, { innerWidth: 375, innerHeight: 667 });
  botao = document.body.appendChild(document.createElement("button"));
  caixa(botao, 200, 64);
  parar = vigiarToques();
});
afterEach(() => {
  parar();
  document.body.innerHTML = "";
  vi.useRealTimers();
});

describe("de onde a folha nasce", () => {
  it("o item tocado agora há pouco, mesmo tocando no que está dentro dele", () => {
    const dentro = botao.appendChild(document.createElement("span"));
    tocar(dentro);
    expect(origemDoToque()?.el).toBe(botao);
  });
  it("toque velho, item que saiu da tela ou item grande demais não contam", () => {
    tocar(botao);
    vi.advanceTimersByTime(700);
    expect(origemDoToque()).toBeNull();
    tocar(botao);
    botao.remove();
    expect(origemDoToque()).toBeNull();
    document.body.append(botao);
    caixa(botao, 0, 600);
    tocar(botao);
    expect(origemDoToque()).toBeNull();
  });
  it("as medidas partem do lugar final da folha", () => {
    tocar(botao);
    expect(atributosDeNascer(origemDoToque()!, { top: 267, left: 0, right: 375 })).toEqual({
      "--o-y": "-67px",
      "--o-h": "64px",
      "--o-l": "16px",
      "--o-r": "16px",
    });
  });
});
