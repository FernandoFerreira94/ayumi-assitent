import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { BookingOverlay } from "@/features/appointments/BookingOverlay";

describe("BookingOverlay", () => {
  it("enquanto agenda: título, frase e as três etapas", () => {
    render(
      <BookingOverlay
        booking={{ steps: ["done", "run", "wait"], slow: false, who: "Ana", service: "Corte", result: null }}
        onDone={vi.fn()}
        onRetry={vi.fn()}
        onPickAnother={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole("status")).toHaveTextContent("Agendando…O Bubbly está cuidando de tudo.");
    expect(screen.getAllByRole("listitem").map((li) => `${li.textContent}:${li.dataset.s}`)).toEqual([
      "Conferindo se o horário está livre:done",
      "Salvando na agenda:run",
      "Programando o lembrete no WhatsApp:wait",
    ]);
    expect(screen.queryByRole("button")).toBeNull();
  });
});
