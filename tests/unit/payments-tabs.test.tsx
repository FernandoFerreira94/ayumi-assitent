import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search.value) }));

const { MonthNav, PaymentsTabs } = await import("@/features/payments/ui/PaymentsTabs");

const panels = { movimentos: <p>extrato</p>, receber: <p>em aberto</p>, configurar: <p>regras</p> };

describe("abas de Pagamentos", () => {
  afterEach(() => {
    search.value = "";
    window.history.replaceState(null, "", "/");
  });

  it("três abas na ordem", () => {
    render(<PaymentsTabs initial="movimentos" panels={panels} />);
    expect(screen.getAllByRole("tab").map((t) => t.textContent)).toEqual(["Movimentos", "A receber", "Configurar"]);
  });

  it("?aba=receber abre direto; trocar guarda na URL", () => {
    search.value = "aba=receber";
    render(<PaymentsTabs initial="receber" panels={panels} />);
    expect(screen.getByRole("tab", { name: "A receber" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Configurar" }));
    expect(window.location.search).toBe("?aba=configurar");
    fireEvent.click(screen.getByRole("tab", { name: "Movimentos" }));
    expect(window.location.search).toBe("");
  });

  it("um link da própria página para outra aba troca a aba", () => {
    const { rerender } = render(<PaymentsTabs initial="movimentos" panels={panels} />);
    search.value = "aba=receber";
    rerender(<PaymentsTabs initial="receber" panels={panels} />);
    expect(screen.getByRole("tab", { name: "A receber" })).toHaveAttribute("aria-selected", "true");
  });

  it("mês anterior e próximo mantêm a aba", () => {
    search.value = "aba=receber&m=2026-11";
    render(<MonthNav month="2026-11" label="Novembro 2026" />);
    expect(screen.getByRole("link", { name: "Mês anterior" })).toHaveAttribute("href", "/pagamentos?m=2026-10&aba=receber");
    expect(screen.getByRole("link", { name: "Próximo mês" })).toHaveAttribute("href", "/pagamentos?m=2026-12&aba=receber");
  });
});
