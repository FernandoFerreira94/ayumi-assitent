import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { applyMascot } from "@/components/brand/applyMascot";
import { setBond } from "@/components/brand/bond-store";

vi.mock("@/components/brand/useWeather", () => ({ useWeather: () => null }));
vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/features/finance/hide-values", () => ({ useValuesHidden: () => false, setValuesHidden: vi.fn() }));

const { DayHero } = await import("@/features/appointments/DayHero");
const briefing = { mood: "neutral" as const, lines: ["Dia tranquilo."], active: 0, allDone: false, morning: false };

/** Topo do Painel: os ganhos do dia só aparecem quando o servidor manda os valores (gerente não recebe). */
describe("DayHero", () => {
  it("com valores mostra os ganhos do dia", () => {
    render(<DayHero briefing={briefing} isToday receivedCents={5000} forecastCents={12000} />);
    expect(screen.getByRole("region", { name: "Ganhos de hoje" })).toBeInTheDocument();
  });

  it("com voz própria, o mascote abre o dia antes do resumo", async () => {
    vi.useFakeTimers();
    applyMascot("gorila");
    setBond({ days: 40, formal: false });
    render(<DayHero briefing={{ ...briefing, active: 7, morning: true }} isToday name="Lia" receivedCents={null} forecastCents={null} />);
    await act(async () => void vi.advanceTimersByTime(700));
    expect(screen.getByRole("button", { name: /Acordou, monstro\? 7 hoje/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Ver a próxima fala do mascote" }));
    expect(screen.getByRole("button", { name: /Dia tranquilo/ })).toBeInTheDocument();
    vi.useRealTimers();
  });

  it("sem valores (null) não mostra a caixa de ganhos nem o olhinho", () => {
    render(<DayHero briefing={briefing} isToday receivedCents={null} forecastCents={null} />);
    expect(screen.queryByRole("region", { name: /Ganhos/ })).toBeNull();
    expect(screen.queryByText(/Recebido/)).toBeNull();
    expect(screen.queryByRole("button", { name: /valores/ })).toBeNull();
  });
});
