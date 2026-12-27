import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TeamDayList } from "@/features/appointments/TeamDayList";

const columns = [
  { id: "p1", label: "Ana", color: "lav" as const },
  { id: "p2", label: "Bia", color: "rosa" as const },
];
const payment = {
  state: "unpaid" as const,
  label: "A pagar",
  method: null,
  paidCents: 0,
  remainingCents: 4500,
  requestedCents: 0,
};
const appt = (id: string, start: number, professionalId: string) => ({
  id,
  start,
  end: start + 60,
  clientName: `Cliente ${id}`,
  serviceName: "Unha",
  status: "confirmed" as const,
  price: "R$ 45,00",
  priceCents: 4500,
  payment,
  professionalId,
});

describe("lista do dia em Todas (celular)", () => {
  const list = (onOpen = vi.fn()) =>
    render(
      <TeamDayList
        date="2030-01-07"
        columns={columns}
        appointments={[appt("c", 900, "p1"), appt("a", 540, "p2"), appt("b", 600, "p1")]}
        blocks={[{ id: "f", start: 720, end: 780, reason: "Feriado", professionalId: null }]}
        onOpen={onOpen}
      />,
    );

  it("vem em ordem de horário, com o nome de quem atende", () => {
    list();
    const rows = screen.getAllByRole("button");
    expect(rows.map((r) => r.getAttribute("aria-label"))).toEqual([
      "09:00, Cliente a, Unha, com Bia, confirmado",
      "10:00, Cliente b, Unha, com Ana, confirmado",
      "12:00, Feriado, estabelecimento todo",
      "15:00, Cliente c, Unha, com Ana, confirmado",
    ]);
    expect(rows[0]).toHaveTextContent("● Bia");
  });

  it("três linhas: término, valor, duração e status por extenso", () => {
    list();
    const [first] = screen.getAllByRole("button");
    for (const text of ["09:00", "10:00", "R$ 45,00", "Unha · 1h", "Confirmado"]) expect(first).toHaveTextContent(text);
  });

  it("borda da esquerda segue a categoria; bloqueio fica sem", () => {
    render(
      <TeamDayList
        date="2030-01-07"
        columns={columns}
        appointments={[
          { ...appt("a", 540, "p1"), status: "done" as const },
          appt("b", 600, "p1"),
          { ...appt("c", 660, "p1"), status: "pending_confirmation" as const },
          { ...appt("d", 700, "p1"), payment: { ...payment, state: "deposit_requested" as const, requestedCents: 1000 } },
        ]}
        blocks={[{ id: "f", start: 720, end: 780, reason: "Feriado", professionalId: null }]}
        onOpen={vi.fn()}
      />,
    );
    const rows = screen.getAllByRole("button");
    expect(rows.map((r) => r.dataset.category)).toEqual(["done", "confirmed", "pending", "signal", undefined]);
    ["border-l-ok!", "border-l-read!", "border-l-wait!", "border-l-fail!"].forEach((c, i) => expect(rows[i]).toHaveClass(c));
    expect(rows[0]!.querySelector("svg")).not.toBeNull();
    expect(rows[0]).toHaveAccessibleName("09:00, Cliente a, Unha, com Ana, atendido");
    expect(rows[3]).toHaveTextContent("Falta sinal");
    expect(rows[4]!.className).not.toContain("border-l-");
  });

  it("tocar abre o agendamento", () => {
    const onOpen = vi.fn();
    list(onOpen);
    fireEvent.click(screen.getByRole("button", { name: /Cliente b/ }));
    expect(onOpen).toHaveBeenCalledWith("b");
  });

  it("dia vazio avisa", () => {
    render(<TeamDayList date="2030-01-07" columns={columns} appointments={[]} blocks={[]} onOpen={vi.fn()} />);
    expect(screen.getByText("Nenhum atendimento neste dia")).toBeInTheDocument();
  });
});
