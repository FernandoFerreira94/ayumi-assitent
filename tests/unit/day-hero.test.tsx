import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/brand/useWeather", () => ({ useWeather: () => null }));
vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/features/finance/hide-values", () => ({ useValuesHidden: () => false, setValuesHidden: vi.fn() }));

const { DayHero } = await import("@/features/appointments/DayHero");
const briefing = { mood: "neutral" as const, lines: ["Dia tranquilo."] };

/** Topo do Painel: os ganhos do dia só aparecem quando o servidor manda os valores (gerente não recebe). */
describe("DayHero", () => {
  it("com valores mostra os ganhos do dia", () => {
    render(<DayHero briefing={briefing} isToday receivedCents={5000} forecastCents={12000} />);
    expect(screen.getByRole("region", { name: "Ganhos de hoje" })).toBeInTheDocument();
  });

  it("sem valores (null) não mostra a caixa de ganhos nem o olhinho", () => {
    render(<DayHero briefing={briefing} isToday receivedCents={null} forecastCents={null} />);
    expect(screen.queryByRole("region", { name: /Ganhos/ })).toBeNull();
    expect(screen.queryByText(/Recebido/)).toBeNull();
    expect(screen.queryByRole("button", { name: /valores/ })).toBeNull();
  });
});
