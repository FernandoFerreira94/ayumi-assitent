import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PassaTela, { PASSA_PX, podePassar, rumo } from "@/components/nav/PassaTela";

vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => null, followGlass: () => () => {} }));
const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => router }));
const router = { push };

describe("rumo", () => {
  it("só vai com o dedo para a esquerda, quase reto e logo depois de encostar", () => {
    expect(rumo(-5, 2, 40)).toBeNull();
    expect(rumo(-30, 6, 90)).toBe("vai");
    expect(rumo(30, 2, 90)).toBe("nao");
    expect(rumo(-20, 16, 90)).toBe("nao");
    expect(rumo(-30, 2, 400)).toBe("nao");
    expect(rumo(0, 0, 400)).toBe("nao");
  });
});

describe("podePassar", () => {
  it("fica fora da borda, de campo, de janela e do que não é a página", () => {
    document.body.innerHTML = `<main><p id="a">x</p><input id="b"><div role="dialog"><i id="c"></i></div><div data-passa-nao><i id="d"></i></div></main><nav id="e"></nav>`;
    const el = (id: string) => document.getElementById(id)!;
    expect(podePassar(el("a"), 200)).toBe(true);
    expect(podePassar(el("a"), 5)).toBe(false);
    expect(podePassar(el("a"), window.innerWidth - 5)).toBe(false);
    for (const id of ["b", "c", "d", "e"]) expect(podePassar(el(id), 200), id).toBe(false);
  });

  it("lista que rola de lado continua rolando", () => {
    document.body.innerHTML = `<main><div id="l" style="overflow-x:auto"><b id="a">x</b></div></main>`;
    const lista = document.getElementById("l")!;
    Object.defineProperty(lista, "clientWidth", { value: 100 });
    expect(podePassar(document.getElementById("a")!, 200)).toBe(true);
    Object.defineProperty(lista, "scrollWidth", { value: 300 });
    expect(podePassar(document.getElementById("a")!, 200)).toBe(false);
  });
});

describe("PassaTela", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    push.mockClear();
  });

  const monta = () => {
    render(
      <>
        <main>Painel</main>
        <PassaTela href="/calendario" nome="Calendário" icone={null} />
      </>,
    );
    return screen.getByText("Painel");
  };
  const dedo = (
    tipo: "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel",
    el: Element,
    x: number,
    pointerType = "touch",
  ) => fireEvent[tipo](el, { pointerId: 1, pointerType, clientX: x, clientY: 300 });

  it("solta depois do limite: abre a próxima tela", () => {
    const main = monta();
    dedo("pointerDown", main, 300);
    dedo("pointerMove", main, 270);
    expect(screen.getByText("Próxima tela")).toBeInTheDocument();
    dedo("pointerMove", main, 300 - PASSA_PX - 5);
    expect(screen.getByText("Solte para abrir")).toBeInTheDocument();
    dedo("pointerUp", main, 300 - PASSA_PX - 5);
    expect(push).toHaveBeenCalledExactlyOnceWith("/calendario");
  });

  it("solta antes, volta ou o navegador toma o gesto: não abre e a gota sai", () => {
    const main = monta();
    const gota = document.querySelector(".passa-gota")!;
    for (const fim of ["pointerUp", "pointerCancel"] as const) {
      dedo("pointerDown", main, 300);
      dedo("pointerMove", main, 300 - PASSA_PX - 5);
      dedo("pointerMove", main, 260);
      dedo(fim, main, 260);
      expect(gota).toHaveAttribute("data-fase", "volta");
      act(() => vi.runAllTimers());
      expect(gota).not.toHaveAttribute("data-fase");
    }
    expect(push).not.toHaveBeenCalled();
  });

  it("mouse não passa de tela, e ao sair a página volta a rolar como antes", () => {
    const { unmount } = render(<PassaTela href="/calendario" nome="Calendário" icone={null} />, {
      container: document.body.appendChild(document.createElement("main")),
    });
    const main = document.querySelector("main")!;
    expect(document.documentElement).toHaveAttribute("data-passa");
    dedo("pointerDown", main, 300, "mouse");
    dedo("pointerMove", main, 100, "mouse");
    dedo("pointerUp", main, 100, "mouse");
    expect(push).not.toHaveBeenCalled();
    unmount();
    expect(document.documentElement).not.toHaveAttribute("data-passa");
  });
});
