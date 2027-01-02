import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

let path = "/agenda";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
import { limpar, marcar, MoverHost, voltarDuet } from "@/features/duet/mover";
import { setDuet } from "@/features/duet/useDuet";

const rumo = () => document.documentElement.dataset.rumo;

beforeEach(() => {
  path = "/agenda";
  window.history.replaceState(null, "", "/agenda");
  act(() => setDuet(true));
});
afterEach(() => {
  limpar();
  act(() => setDuet(false));
  vi.useRealTimers();
});

function tocar(link: React.ReactElement, ev: object = {}) {
  const tela = () => (
    <div onClick={(e) => e.preventDefault()}>
      <MoverHost />
      {link}
    </div>
  );
  const r = render(tela());
  fireEvent.click(r.getByRole("link"), ev);
  return { ...r, deNovo: () => r.rerender(tela()) };
}

describe("toque vira movimento", () => {
  it("link da barra marca o lado", () => {
    tocar(<nav data-mover="barra"><a href="/clientes">Clientes</a></nav>);
    expect(rumo()).toBe("frente");
  });
  it("link no conteúdo cresce a partir dele", () => {
    tocar(<a href="/ajustes/plano">Plano</a>);
    expect(rumo()).toBe("cresce");
    expect(document.documentElement.style.getPropertyValue("--o-k")).not.toBe("");
  });
  it.each([
    ["outra janela", <a key="a" href="/clientes" target="_blank">x</a>, {}],
    ["outro site", <a key="b" href="https://exemplo.com/clientes">x</a>, {}],
    ["mesma tela", <a key="c" href="/agenda?d=2027-01-02">x</a>, {}],
    ["download", <a key="d" href="/clientes" download>x</a>, {}],
    ["ctrl", <a key="e" href="/clientes">x</a>, { ctrlKey: true }],
  ])("não mexe: %s", (_n, link, ev) => {
    tocar(link, ev);
    expect(rumo()).toBeUndefined();
  });
  it("sem a chave não faz nada", () => {
    act(() => setDuet(false));
    tocar(<a href="/clientes">x</a>);
    expect(rumo()).toBeUndefined();
  });
  it("o último toque vale e a limpeza tira tudo", () => {
    marcar("frente");
    marcar("cresce", { l: 10, t: 20, w: 100, h: 50, r: 12 });
    expect(rumo()).toBe("cresce");
    limpar();
    expect(rumo()).toBeUndefined();
    expect(document.documentElement.style.getPropertyValue("--o-l")).toBe("");
  });
  it("a tela trocou: limpa sozinho depois do movimento", () => {
    vi.useFakeTimers();
    const r = tocar(<a href="/clientes">x</a>);
    expect(rumo()).toBe("frente");
    path = "/clientes";
    r.deNovo();
    act(() => void vi.advanceTimersByTime(1400));
    expect(rumo()).toBeUndefined();
  });
  it("o link não levou a lugar nenhum: não fica marcado para sempre", () => {
    vi.useFakeTimers();
    tocar(<a href="/clientes">x</a>);
    act(() => void vi.advanceTimersByTime(9000));
    expect(rumo()).toBeUndefined();
  });
});

describe("voltar", () => {
  it("sem suporte no aparelho volta na hora", () => {
    const volta = vi.fn();
    voltarDuet(volta);
    expect(volta).toHaveBeenCalledTimes(1);
    expect(rumo()).toBeUndefined();
  });
});
