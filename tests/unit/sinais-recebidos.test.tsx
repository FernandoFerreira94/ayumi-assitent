import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DepositsNote } from "@/features/finance/DepositsNote";

describe("sinais recebidos ao lado do saldo", () => {
  it("mostra o valor e quando entra no saldo", () => {
    render(<DepositsNote cents={1350} />);
    expect(screen.getByText(/13,50/)).toBeTruthy();
    expect(screen.getByText(/quando o atendimento for concluído/)).toBeTruthy();
  });
  it("sem sinal não mostra nada", () => {
    expect(render(<DepositsNote cents={0} />).container.textContent).toBe("");
  });
});
