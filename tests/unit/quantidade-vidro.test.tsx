import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas data-testid="vidro" />, followGlass: vi.fn() }));

import { DurationStepper } from "@/features/appointments/DurationStepper";
import { setGlass } from "@/features/glass/useGlass";

const host = () => document.querySelector("[data-glass-host]");

describe("quantidade em vidro", () => {
  beforeEach(() => act(() => setGlass(true)));
  afterEach(() => act(() => setGlass(false)));

  it("menos, número e mais ficam em uma peça só, e o leitor ouve o texto pronto", () => {
    const onChange = vi.fn();
    render(<DurationStepper minutes={90} changed={false} onChange={onChange} />);
    const peca = host()!;
    expect(screen.getByRole("group", { name: "Duração" })).toBe(peca);
    expect(screen.getByRole("status").textContent).toBe("1h30");
    fireEvent.click(screen.getByRole("button", { name: "Aumentar 15 minutos" }));
    expect(onChange).toHaveBeenLastCalledWith(105);
    fireEvent.click(screen.getByRole("button", { name: "Diminuir 15 minutos" }));
    expect(onChange).toHaveBeenLastCalledWith(75);
  });

  it("no limite, o botão desliga", () => {
    render(<DurationStepper minutes={15} changed onChange={() => {}} />);
    expect(screen.getByRole("button", { name: "Diminuir 15 minutos" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("status").textContent).toBe("15 min");
  });

  it("sem a chave, o controle de hoje", () => {
    act(() => setGlass(false));
    render(<DurationStepper minutes={90} changed={false} onChange={() => {}} />);
    expect(host()).toBeNull();
    expect(screen.getByText("1h30")).toBeTruthy();
  });
});
