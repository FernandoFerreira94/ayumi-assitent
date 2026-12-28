import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/appointments/PaymentSheet", () => ({
  PaymentSheet: ({ clientName, children }: { clientName: string; children: React.ReactNode }) => (
    <button type="button" aria-label={`folha de ${clientName}`}>
      {children}
    </button>
  ),
}));

const { ToReceive } = await import("@/features/payments/ui/ToReceive");
const { paymentView } = await import("@/features/appointments/payment");

const item = {
  id: "1",
  startsAt: new Date("2026-12-10T13:00:00Z"),
  clientName: "Bia",
  serviceName: "Escova",
  priceCents: 8000,
  payment: paymentView({ status: "confirmed", startsAt: new Date("2026-12-10T13:00:00Z"), priceCents: 8000, paidAt: null, paymentMethod: null, paidCents: 3000 }),
};

describe("A receber", () => {
  it("cada linha mostra cliente, serviço, o que falta e abre a folha", () => {
    render(<ToReceive items={[item]} />);
    const linha = screen.getByRole("button", { name: "folha de Bia" });
    expect(linha).toHaveTextContent("Bia");
    expect(linha).toHaveTextContent("Escova");
    expect(linha).toHaveTextContent(/falta R\$\s50,00/);
    fireEvent.click(linha);
  });

  it("vazia diz que não há ninguém em aberto", () => {
    render(<ToReceive items={[]} />);
    expect(screen.getByText("Ninguém com pagamento em aberto nesse mês.")).toBeInTheDocument();
  });
});
