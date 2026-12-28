import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CashSummary } from "@/features/finance/CashSummary";

describe("caixa no Financeiro", () => {
  it("três números; só A receber é link, e leva o mês", () => {
    render(<CashSummary cashCents={13500} toPayCents={5000} toPayCount={2} advanceCents={3000} month="2026-11" />);
    expect(screen.getByText("Entrou no caixa").parentElement).toHaveTextContent(/135,00/);
    expect(screen.getByText("Adiantado e sinais").parentElement).toHaveTextContent(/30,00/);
    const link = screen.getByRole("link");
    expect(link).toHaveTextContent("A receber");
    expect(link).toHaveTextContent(/50,00/);
    expect(link).toHaveTextContent("2 atendimentos");
    expect(link).toHaveAttribute("href", "/pagamentos?aba=receber&m=2026-11");
  });
});
