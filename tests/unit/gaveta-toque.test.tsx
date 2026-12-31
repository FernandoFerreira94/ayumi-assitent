// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Drawer } from "@/components/ui/Gaveta";

const mudou = vi.fn();
let entrando = true;

function toca() {
  const botao = screen.getByRole("button", { name: "Sinal" });
  fireEvent.pointerDown(botao, { pointerId: 1 });
  fireEvent.pointerUp(botao, { pointerId: 1 });
}

beforeEach(() => {
  mudou.mockClear();
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  // Painel de 440 px ainda 340 px para fora da tela
  vi.stubGlobal(
    "getComputedStyle",
    () => ({ display: "block", animationName: "none", transform: "matrix(1, 0, 0, 1, 340, 0)", getPropertyValue: () => "" }) as unknown as CSSStyleDeclaration,
  );
  Object.assign(Element.prototype, {
    setPointerCapture() {},
    getBoundingClientRect: () => new DOMRect(0, 0, 440, 700),
    getAnimations: () => (entrando ? [{ animationName: "slideFromRight" }] : []),
  });
  render(
    <Drawer.Root open direction="right" onOpenChange={mudou}>
      <Drawer.Portal>
        <Drawer.Content>
          <Drawer.Title>Pedido</Drawer.Title>
          <Drawer.Description>Descrição</Drawer.Description>
          <button type="button">Sinal</button>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>,
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("tocar no painel lateral", () => {
  it("enquanto ele entra não conta como puxar para fechar", () => {
    entrando = true;
    toca();
    expect(mudou).not.toHaveBeenCalled();
  });

  it("depois que ele entrou, puxado para o lado, fecha", () => {
    entrando = false;
    toca();
    expect(mudou).toHaveBeenCalledWith(false);
  });
});
