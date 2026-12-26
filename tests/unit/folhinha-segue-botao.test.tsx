// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Folhinha } from "@/components/ui/Folhinha";

vi.mock("@/components/ui/GlassFill", () => ({ GlassFill: () => null }));
vi.mock("@/components/ui/seguirVidro", () => ({ seguirVidro: () => {} }));

// jsdom não tem popover
const proto = HTMLElement.prototype as unknown as { showPopover?: () => void };

describe("Folhinha acompanha o botão até ele parar", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    proto.showPopover = () => {};
  });
  afterEach(() => {
    vi.useRealTimers();
    delete proto.showPopover;
  });

  it("em aparelho lento a gaveta passa de 0,7 s subindo, e a pergunta termina no lugar certo", () => {
    const ancora = createRef<HTMLButtonElement>();
    let y = 600;
    const { container } = render(<button ref={ancora}>Cancelar</button>);
    const botao = container.querySelector("button")!;
    botao.getBoundingClientRect = () => new DOMRect(100, y, 80, 44);
    const { container: folha } = render(
      <Folhinha id="p" ancora={ancora} onClose={() => {}}>
        <button>Voltar</button>
      </Folhinha>,
    );
    const el = folha.querySelector<HTMLElement>("#p")!;
    expect(el.style.top).toBe("594px");
    // Sobe devagar por 1,5 s e para
    for (let t = 0; t < 1500; t += 100) {
      y -= 10;
      vi.advanceTimersByTime(100);
    }
    vi.advanceTimersByTime(100);
    expect(el.style.top).toBe(`${y - 6}px`);
    // Parou: não fica medindo para sempre
    vi.advanceTimersByTime(1000);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each([
    { tela: 659, y: 330, lado: "acima", justa: false },
    { tela: 659, y: 311, lado: "acima", justa: true },
    { tela: 659, y: 250, lado: "abaixo", justa: false },
    { tela: 600, y: 250, lado: "abaixo", justa: true },
  ])("tela de $tela, botão em $y: fica $lado sem cobrir o botão (apertada: $justa)", ({ tela, y, lado, justa }) => {
    vi.stubGlobal("innerHeight", tela);
    // jsdom não mede: 306 de altura natural, até `--cabe` quando apertada
    const altura = vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockImplementation(function (this: HTMLElement) {
      return Math.min(306, parseFloat(this.style.getPropertyValue("--cabe")) || 306);
    });
    const ancora = createRef<HTMLButtonElement>();
    const { container } = render(<button ref={ancora}>Cancelar</button>);
    container.querySelector("button")!.getBoundingClientRect = () => new DOMRect(100, y, 80, 48);
    const { container: folha } = render(
      <Folhinha id="p" ancora={ancora} onClose={() => {}}>
        <button>Voltar</button>
      </Folhinha>,
    );
    const el = folha.querySelector<HTMLElement>("#p")!;
    const topo = parseFloat(el.style.top);
    expect(el.hasAttribute("data-justa")).toBe(justa);
    if (lado === "acima") expect(topo + el.offsetHeight).toBe(y - 6);
    else expect(topo).toBe(y + 48 + 6);
    expect(topo).toBeGreaterThanOrEqual(12);
    expect(topo + el.offsetHeight).toBeLessThanOrEqual(tela - 12);
    altura.mockRestore();
    vi.unstubAllGlobals();
  });
});
