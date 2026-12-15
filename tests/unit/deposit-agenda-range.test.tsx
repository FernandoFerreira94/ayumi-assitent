// tests/unit/deposit-agenda-range.test.tsx
import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/features/appointments/AppointmentCard", () => ({ AppointmentCard: () => null }));

import { DepositAgenda, type AgendaItem } from "@/features/appointments/DepositAgenda";
import { paymentView } from "@/features/appointments/payment";

function item(id: string, when: string, status: AgendaItem["status"], clientName: string): AgendaItem {
  const startsAt = new Date(`${when}-03:00`);
  return {
    id,
    startsAt,
    minutes: 60,
    clientId: `c-${id}`,
    clientName,
    clientPhone: "",
    serviceId: "s",
    serviceName: "Unha",
    professionalId: "p",
    priceCents: 10000,
    status,
    payment: paymentView({
      paidAt: null,
      startsAt,
      status,
      paymentMethod: null,
      priceCents: 10000,
      paidCents: 0,
      depositRequestedCents: null,
    }),
  };
}

describe("DepositAgenda: intervalo fixo (Ver atendimentos da Gestão)", () => {
  beforeEach(() => {
    window.matchMedia ??= (q: string) =>
      ({
        matches: false,
        media: q,
        addEventListener() {},
        removeEventListener() {},
        addListener() {},
        removeListener() {},
      }) as unknown as MediaQueryList;
  });
  const items = [item("a", "2020-01-03T10:00:00", "done", "Cliente antiga"), item("b", "2020-01-10T10:00:00", "no_show", "Faltosa")];

  it("mostra os atendimentos passados do intervalo e esconde os chips de período", () => {
    render(<DepositAgenda items={items} initialPeriod="semana" initialGroup={null} fixedRange />);
    expect(screen.getByText("Cliente antiga")).toBeInTheDocument();
    expect(screen.getByText("Faltosa")).toBeInTheDocument();
    expect(screen.getByText(/Faltou/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Período" })).not.toBeInTheDocument();
  });

  it("sem dinheiro (gerente): nem resumo em R$ nem valor por linha", () => {
    const { container } = render(
      <DepositAgenda items={items} initialPeriod="semana" initialGroup={null} fixedRange hideMoney />,
    );
    expect(screen.getByText("Cliente antiga")).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Filtrar pelo sinal" })).not.toBeInTheDocument();
    expect(container.textContent).not.toMatch(/R\$/);
  });

  it("com dinheiro (dona): resumo e valores aparecem", () => {
    const { container } = render(<DepositAgenda items={items} initialPeriod="semana" initialGroup={null} fixedRange />);
    expect(screen.getByRole("group", { name: "Filtrar pelo sinal" })).toBeInTheDocument();
    expect(container.textContent).toMatch(/R\$/);
  });

  it("sem intervalo fixo: chips de período, como antes", () => {
    render(<DepositAgenda items={items} initialPeriod="semana" initialGroup={null} />);
    expect(screen.getByRole("group", { name: "Período" })).toBeInTheDocument();
  });
});
