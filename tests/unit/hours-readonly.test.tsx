import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/hours/actions", () => ({ saveWorkingHours: vi.fn() }));

const { HoursForm } = await import("@/features/hours/HoursForm");

describe("HoursForm somente leitura (CLT)", () => {
  it("mostra o aviso, trava os campos e não tem botão de salvar", () => {
    render(<HoursForm week={[]} readOnly />);
    expect(screen.getByText("Horário definido pelo estúdio")).toBeInTheDocument();
    for (const el of [...screen.getAllByRole("checkbox"), ...screen.getAllByRole("combobox")]) expect(el).toBeDisabled();
    expect(screen.queryByRole("button", { name: /Salvar expediente/ })).not.toBeInTheDocument();
  });

  it("sem readOnly continua editável", () => {
    render(<HoursForm week={[]} />);
    expect(screen.queryByText("Horário definido pelo estúdio")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Salvar expediente/ })).toBeInTheDocument();
  });
});
