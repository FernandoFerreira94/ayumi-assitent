import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { applyMascot } from "@/components/brand/applyMascot";
import { setBond } from "@/components/brand/bond-store";
import { BookingOverlay, type Booking } from "@/features/appointments/BookingOverlay";

const booking = (result: Booking["result"]): Booking => ({ steps: ["done", "done", "done"], slow: false, who: "Ana", service: "Corte", result });
const show = (result: Booking["result"]) =>
  render(<BookingOverlay booking={booking(result)} onDone={vi.fn()} onRetry={vi.fn()} onPickAnother={vi.fn()} onClose={vi.fn()} />);

describe("Agendado com a voz do mascote", () => {
  afterEach(() => {
    applyMascot("bolha");
    setBond({ days: 0, formal: false });
  });

  it("sucesso fala com a voz; aviso e erro ficam no texto de sempre", () => {
    applyMascot("mia");
    setBond({ days: 10, formal: false });
    show({ kind: "ok", id: "1" });
    expect(screen.getByText("Agendado. De nada.")).toBeInTheDocument();
    show({ kind: "warn", id: "1", reason: "off" });
    expect(screen.getByText("Agendado, sem lembrete")).toBeInTheDocument();
    show({ kind: "error", code: "TIMEOUT" });
    expect(screen.getByText("Não deu para agendar")).toBeInTheDocument();
  });

  it("mascote sem voz mantém Agendado!", () => {
    applyMascot("caramelo");
    show({ kind: "ok", id: "1" });
    expect(screen.getByText("Agendado!")).toBeInTheDocument();
  });
});
