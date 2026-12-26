// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { contaAviso } from "@/components/feedback/ultimo-aviso";
import { Botao, lugar } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { setGlass } from "@/features/glass/useGlass";

vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => null }));

const Salvar = ({ indo }: { indo: boolean }) => (
  <Botao type="button" className="btn-tint mt-2 flex min-h-13 w-full rounded-2xl px-5">
    {indo ? <span className="spin" /> : null}
    {indo ? "Salvando…" : "Salvar"}
  </Botao>
);
const estado = () => screen.getByRole("button").dataset.estado;

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  act(() => setGlass(false));
});

describe("Botao", () => {
  it("sem a chave é o botão de sempre, com as mesmas classes e o mesmo conteúdo", () => {
    const { container } = render(
      <Botao className="btn-tint flex px-4">
        <Icon name="plus" size={18} /> Criar
      </Botao>,
    );
    expect(container.innerHTML).toMatch(/^<button class="btn-tint flex px-4"><svg/);
  });

  it("junta a gota enquanto a tela trabalha e só mostra o visto se o app avisou que deu certo", () => {
    vi.useFakeTimers({ now: 1000 });
    act(() => setGlass(true));
    const { rerender } = render(<Salvar indo={false} />);
    expect(estado()).toBe("parado");
    rerender(<Salvar indo />);
    expect(estado()).toBe("ocupado");
    contaAviso("error");
    rerender(<Salvar indo={false} />);
    expect(estado()).toBe("parado");
    vi.advanceTimersByTime(50);
    rerender(<Salvar indo />);
    contaAviso("success");
    rerender(<Salvar indo={false} />);
    expect(estado()).toBe("certo");
    act(() => void vi.advanceTimersByTime(1500));
    expect(estado()).toBe("parado");
  });

  it("um aviso de sucesso antigo não vale para esta vez", () => {
    vi.useFakeTimers({ now: 1000 });
    contaAviso("success");
    vi.advanceTimersByTime(10);
    act(() => setGlass(true));
    const { rerender } = render(<Salvar indo />);
    rerender(<Salvar indo={false} />);
    expect(estado()).toBe("parado");
  });

  it("guarda só o lugar que a tela pediu", () => {
    expect(lugar("btn-tint mt-2 flex min-h-13 w-full rounded-2xl px-5 md:ml-auto shrink-0")).toBe(
      "mt-2 w-full md:ml-auto shrink-0",
    );
  });
});
