import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const { answer, success } = vi.hoisted(() => ({
  answer: vi.fn(async (): Promise<{ ok: boolean; code?: string }> => ({ ok: true })),
  success: vi.fn(),
}));
vi.mock("@/features/holidays/actions", () => ({ answerHoliday: answer }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success, error: vi.fn() } }));

import { HolidayAsk } from "@/features/holidays/HolidayAsk";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const holiday = { date: "2027-03-19", name: "Dia de São José", clients: 2, state: "off" as const };
const show = (extra: Partial<Omit<typeof holiday, "state">> & { state?: "off" | "open" | "past" } = {}) => {
  const close = vi.fn();
  render(<HolidayAsk noticeId="n1" holiday={{ ...holiday, ...extra }} onClose={close} />);
  return close;
};

describe("pergunta do feriado", () => {
  it("mostra o dia, quem já está marcado e os dois botões em ordem", () => {
    show();
    expect(screen.getByText("Sexta, 19/03, está como folga. Ninguém consegue marcar nesse dia.")).toBeTruthy();
    expect(screen.getByText("2 clientes já estavam marcados e continuam na agenda.")).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Manter folga", "Abrir para atendimento"]);
  });
  it.each([
    ["Manter folga", false, "Folga mantida"],
    ["Abrir para atendimento", true, "Dia aberto para atendimento"],
  ])("%s responde e fecha", async (label, open, toast) => {
    const close = show();
    fireEvent.click(screen.getByText(label));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(answer).toHaveBeenCalledWith("n1", open);
    expect(success).toHaveBeenCalledWith(toast);
  });
  it("erro mantém o diálogo", async () => {
    answer.mockResolvedValueOnce({ ok: false, code: "UNKNOWN" });
    const close = show();
    fireEvent.click(screen.getByText("Manter folga"));
    await waitFor(() => expect(answer).toHaveBeenCalled());
    expect(close).not.toHaveBeenCalled();
  });
  it.each([
    ["open", "Esse dia já está aberto para atendimento."],
    ["past", "Esse feriado já passou."],
  ] as const)("estado %s só fecha", (state, text) => {
    show({ state });
    expect(screen.getByText(text)).toBeTruthy();
    expect(screen.getAllByRole("button").map((b) => b.textContent)).toEqual(["Fechar"]);
  });
});
