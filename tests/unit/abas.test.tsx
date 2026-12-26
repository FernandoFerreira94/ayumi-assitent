import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/liquid-glass/glass-lens", () => ({ GlassLens: () => <i data-testid="gota" /> }));

import { Aba, Abas } from "@/components/ui/Abas";
import { GlassSync } from "@/features/glass/GlassSync";
import { setGlass } from "@/features/glass/useGlass";

const Exemplo = () => (
  <Abas papel="radiogroup" label="Período" value="mes" antes="trilho-antigo" className="grid grid-cols-2">
    <Aba on role="radio" aria-checked antes="aba-antiga" className="px-2">
      Mensal
    </Aba>
    <Aba on={false} role="radio" aria-checked={false} antes="aba-antiga">
      Anual
    </Aba>
  </Abas>
);

afterEach(() => act(() => setGlass(false)));

describe("Abas", () => {
  it("sem a chave é o trilho de hoje, sem gota", () => {
    const { container } = render(<Exemplo />);
    const trilho = screen.getByRole("radiogroup", { name: "Período" });
    expect(trilho).toHaveClass("trilho-antigo", { exact: true });
    expect(trilho).not.toHaveAttribute("data-glass-host");
    expect(screen.getByRole("radio", { name: "Mensal" })).toHaveClass("aba-antiga", { exact: true });
    expect(container.querySelector(".abas-marca, span")).toBeNull();
  });

  it("com a chave vira a trilha de vidro, com a marca só na escolhida e os mesmos papéis", async () => {
    setGlass(true);
    render(<Exemplo />);
    const trilho = screen.getByRole("radiogroup", { name: "Período" });
    expect(trilho).toHaveClass("abas-vidro", "grid-cols-2");
    expect(trilho).not.toHaveClass("trilho-antigo");
    const [mensal, anual] = screen.getAllByRole("radio");
    expect(mensal).toBeChecked();
    expect(mensal.querySelector(".abas-marca")).not.toBeNull();
    expect(anual.querySelector(".abas-marca")).toBeNull();
    await waitFor(() => expect(screen.getByTestId("gota")).toBeInTheDocument());
  });
});

describe("GlassSync", () => {
  it("marca o documento para o que muda só em CSS, e desmarca ao sair", () => {
    const { rerender, unmount } = render(<GlassSync on={false} />);
    expect(document.documentElement).not.toHaveAttribute("data-tema-vidro");
    rerender(<GlassSync on />);
    expect(document.documentElement).toHaveAttribute("data-tema-vidro");
    unmount();
    expect(document.documentElement).not.toHaveAttribute("data-tema-vidro");
  });
});
