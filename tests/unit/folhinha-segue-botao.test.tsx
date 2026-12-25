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
});
