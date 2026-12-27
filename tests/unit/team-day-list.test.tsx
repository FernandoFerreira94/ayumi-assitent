import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { TeamDayList } from "@/features/appointments/TeamDayList";

const columns = [
  { id: "p1", label: "Ana", color: "lav" as const },
  { id: "p2", label: "Bia", color: "rosa" as const },
];
const appt = (id: string, start: number, professionalId: string) => ({
  id,
  start,
  end: start + 60,
  clientName: `Cliente ${id}`,
  serviceName: "Unha",
  status: "confirmed" as const,
  payment: { requestedCents: null, paidCents: 0 },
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
      "09:00, Cliente a, Unha, com Bia",
      "10:00, Cliente b, Unha, com Ana",
      "12:00, Feriado, estabelecimento todo",
      "15:00, Cliente c, Unha, com Ana",
    ]);
    expect(rows[0]).toHaveTextContent("● Bia");
  });

  it("só o concluído ganha borda verde e ✓", () => {
    render(
      <TeamDayList
        date="2030-01-07"
        columns={columns}
        appointments={[{ ...appt("a", 540, "p1"), status: "done" as const }, appt("b", 600, "p1")]}
        blocks={[{ id: "f", start: 720, end: 780, reason: "Feriado", professionalId: null }]}
        onOpen={vi.fn()}
      />,
    );
    const [done, ...others] = screen.getAllByRole("button");
    expect(done).toHaveClass("border-ok!");
    expect(done!.querySelector("svg.text-ok")).not.toBeNull();
    expect(done).toHaveAccessibleName("09:00, Cliente a, Unha, com Ana, concluído");
    for (const row of others) {
      expect(row).not.toHaveClass("border-ok!");
      expect(row.querySelector("svg")).toBeNull();
    }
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
