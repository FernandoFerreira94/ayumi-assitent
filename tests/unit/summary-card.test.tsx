import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SummaryCard } from "@/components/ui/SummaryCard";

describe("SummaryCard", () => {
  it("com onClick é um botão com aria-pressed e responde ao toque", () => {
    const onClick = vi.fn();
    render(<SummaryCard tone="ok" icon="check" label="Sinal pago" value="R$ 90,00" pressed onClick={onClick} />);
    const button = screen.getByRole("button", { name: /Sinal pago/ });
    expect(button).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("sem onClick é só leitura", () => {
    render(<SummaryCard tone="blue" icon="wallet" label="Recebido" value="R$ 10,00" hint="no mês" />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
    expect(screen.getByText("no mês")).toBeInTheDocument();
  });

  it("zero marca o valor para ficar cinza", () => {
    const { rerender } = render(<SummaryCard tone="ok" icon="check" label="Pago" value="R$ 0,00" zero />);
    expect(screen.getByText("R$ 0,00")).toHaveAttribute("data-zero", "true");
    rerender(<SummaryCard tone="ok" icon="check" label="Pago" value="R$ 80,00" />);
    expect(screen.getByText("R$ 80,00")).not.toHaveAttribute("data-zero");
  });

  it("contador aparece só quando informado, inclusive zero", () => {
    const { rerender } = render(<SummaryCard tone="wait" icon="clock" label="Sinal pedido" value="x" count={0} />);
    expect(screen.getByText("0")).toBeInTheDocument();
    rerender(<SummaryCard tone="wait" icon="clock" label="Sinal pedido" value="x" />);
    expect(screen.queryByText("0")).not.toBeInTheDocument();
  });
});
