import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { DurationStepper } from "@/features/appointments/DurationStepper";

describe("DurationStepper (passo Tudo certo?)", () => {
  it("padrão: mostra a duração e não tem Voltar ao padrão", async () => {
    const onChange = vi.fn();
    render(<DurationStepper minutes={60} changed={false} onChange={onChange} />);
    expect(screen.getByRole("group", { name: "Duração" }).textContent).toContain("1h");
    expect(screen.queryByRole("button", { name: "Voltar ao padrão" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Aumentar 15 minutos" }));
    expect(onChange).toHaveBeenLastCalledWith(75);
    await userEvent.click(screen.getByRole("button", { name: "Diminuir 15 minutos" }));
    expect(onChange).toHaveBeenLastCalledWith(45);
  });

  it("alterada: Voltar ao padrão restaura", async () => {
    const onChange = vi.fn();
    render(<DurationStepper minutes={90} changed onChange={onChange} />);
    expect(screen.getByRole("group", { name: "Duração" }).textContent).toContain("1h30");
    await userEvent.click(screen.getByRole("button", { name: "Voltar ao padrão" }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("no mínimo (15 min) o − fica desabilitado; no máximo (8h), o +", () => {
    const { rerender } = render(<DurationStepper minutes={15} changed onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Diminuir 15 minutos" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Aumentar 15 minutos" })).toHaveProperty("disabled", false);
    rerender(<DurationStepper minutes={480} changed onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Aumentar 15 minutos" })).toHaveProperty("disabled", true);
  });
});
