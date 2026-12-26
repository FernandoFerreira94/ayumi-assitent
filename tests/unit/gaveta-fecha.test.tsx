// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Drawer } from "@/components/ui/Gaveta";
import { setGlass } from "@/features/glass/useGlass";

const Folha = ({ pedido }: { pedido: string | null }) => (
  <Drawer.Root open={pedido !== null}>
    <Drawer.Portal>
      <Drawer.Overlay />
      <Drawer.Content>
        <Drawer.Title>Editar</Drawer.Title>
        <Drawer.Description>Descrição</Drawer.Description>
        {pedido ? <p>Pedido {pedido}</p> : null}
      </Drawer.Content>
    </Drawer.Portal>
  </Drawer.Root>
);
const Montada = ({ aberta }: { aberta: boolean }) => (aberta ? <Folha pedido="da Ana" /> : null);

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
  // O jsdom não anima: a folha que está fechando só sai quando a animação acaba
  vi.stubGlobal(
    "getComputedStyle",
    (el: Element) =>
      ({
        // Como no navegador, o estilo lido uma vez acompanha a peça
        get animationName() {
          return (el as HTMLElement).dataset.state === "closed" ? "slideToBottom" : "slideFromBottom";
        },
        display: "block",
        getPropertyValue: () => "",
      }) as unknown as CSSStyleDeclaration,
  );
});
afterEach(async () => {
  cleanup();
  await Promise.resolve(); // a despedida da folha que o teste deixou aberta
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  act(() => setGlass(false));
});

describe("fechar a folha no Liquid Glass", () => {
  it("o conteúdo fica até a folha descer", () => {
    act(() => setGlass(true));
    const { rerender } = render(<Folha pedido="da Ana" />);
    rerender(<Folha pedido={null} />);
    expect(screen.getByText("Pedido da Ana")).toBeTruthy();
    rerender(<Folha pedido="da Bia" />);
    expect(screen.getByText("Pedido da Bia")).toBeTruthy();
  });

  it("a folha desmontada aberta volta só como desenho, fecha e some", async () => {
    vi.useFakeTimers();
    act(() => setGlass(true));
    const { rerender } = render(<Montada aberta />);
    await act(async () => rerender(<Montada aberta={false} />));
    const saindo = document.querySelector<HTMLElement>("[data-vaul-drawer]")!;
    expect(saindo.dataset.state).toBe("closed");
    expect(saindo.ariaHidden).toBe("true");
    act(() => void vi.advanceTimersByTime(600));
    expect(document.querySelector("[data-vaul-drawer]")).toBeNull();
  });

  it("sem a chave nada muda: o conteúdo some na hora e a folha desmontada também", async () => {
    const { rerender } = render(<Folha pedido="da Ana" />);
    rerender(<Folha pedido={null} />);
    expect(screen.queryByText("Pedido da Ana")).toBeNull();
    cleanup();
    const outra = render(<Montada aberta />);
    await act(async () => outra.rerender(<Montada aberta={false} />));
    expect(document.querySelector("[data-vaul-drawer]")).toBeNull();
  });
});
