import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyMascot } from "@/components/brand/applyMascot";
import { setBond } from "@/components/brand/bond-store";
import { setGlassPreview } from "@/features/glass/useGlass";

vi.mock("@/components/brand/useWeather", () => ({ useWeather: () => null }));
vi.mock("@/components/brand/Mascot", () => ({
  Mascot: (p: { mood?: string; objeto?: string }) => <i data-testid="mascote" data-humor={p.mood} data-objeto={p.objeto} />,
}));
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

describe("mascote que reage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-10T14:00:00-03:00"));
  });
  afterEach(() => {
    act(() => setGlassPreview(false));
    vi.useRealTimers();
  });

  const humor = () => screen.getByTestId("mascote").dataset.humor;
  const objeto = () => screen.getByTestId("mascote").dataset.objeto;
  const passa = (ms: number) => act(async () => void vi.advanceTimersByTime(ms));
  const hero = (over: Partial<React.ComponentProps<typeof DayHero>> = {}) => (
    <DayHero briefing={{ ...briefing, active: 2 }} isToday receivedCents={5000} forecastCents={12000} {...over} />
  );
  const comPrevia = (over: Partial<React.ComponentProps<typeof DayHero>> = {}) => {
    setGlassPreview(true);
    return render(hero(over));
  };
  const bolha = () => screen.getByTestId("mascote").closest("button")!;

  it("cada toque muda a cara e 3,2 s depois volta", async () => {
    comPrevia();
    const caras: (string | undefined)[] = [];
    for (let n = 0; n < 5; n++) {
      fireEvent.click(bolha());
      caras.push(humor());
    }
    expect(caras).toEqual(["wink", "riso", "amor", "tonto", "wink"]);
    await passa(3200);
    expect(humor()).toBe("neutral");
  });

  it("dorme na virada das 23h sem recarregar", async () => {
    vi.setSystemTime(new Date("2026-03-10T22:59:00-03:00"));
    comPrevia();
    expect(humor()).toBe("sono");
    await passa(60_000);
    expect(humor()).toBe("dormindo");
    expect(objeto()).toBe("cobertor");
  });

  it("dinheiro que entrou hoje: estrela e moeda por 4 s", async () => {
    const { rerender } = comPrevia();
    expect(humor()).toBe("neutral");
    rerender(hero({ receivedCents: 9000 }));
    expect(humor()).toBe("estrela");
    expect(objeto()).toBe("moeda");
    await passa(4000);
    expect(humor()).toBe("neutral");
  });

  it("não comemora valor menor, troca de dia nem quem não vê valores", () => {
    const { rerender } = comPrevia();
    rerender(hero({ receivedCents: 3000 }));
    expect(objeto()).toBeUndefined();
    rerender(hero({ isToday: false, receivedCents: 1000 }));
    rerender(hero({ receivedCents: 20000 }));
    expect(objeto()).toBeUndefined();
    rerender(hero({ receivedCents: null, forecastCents: null }));
    rerender(hero({ receivedCents: 30000 }));
    expect(objeto()).toBeUndefined();
  });

  it("outro dia na tela: neutro e sem objeto", () => {
    vi.setSystemTime(new Date("2026-03-10T09:00:00-03:00"));
    comPrevia({ isToday: false });
    expect(humor()).toBe("neutral");
    expect(objeto()).toBeUndefined();
  });

  it("sem a prévia fica como hoje: neutro e piscada no toque", () => {
    vi.setSystemTime(new Date("2026-03-10T23:30:00-03:00"));
    render(hero());
    expect(humor()).toBe("neutral");
    fireEvent.click(bolha());
    expect(humor()).toBe("wink");
    expect(objeto()).toBeUndefined();
  });
});
