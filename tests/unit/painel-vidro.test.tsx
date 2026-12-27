import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfflineBanner } from "@/components/feedback/OfflineBanner";
import { GoalBar } from "@/features/finance/GoalBar";
import { setGlass } from "@/features/glass/useGlass";
import { FreeHeat } from "@/features/management/ui/FreeHeat";
import { TopBanner } from "@/features/shell/TopBanner";

let hidden = false;
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
vi.mock("@/components/brand/useWeather", () => ({ useWeather: () => null }));
vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/features/finance/GoalSheet", () => ({ GoalSheet: () => null }));
vi.mock("@/features/finance/hide-values", () => ({ useValuesHidden: () => hidden, setValuesHidden: vi.fn() }));
vi.mock("@/components/ui/vidro-motor", () => ({ GlassLayer: () => <canvas />, followGlass: vi.fn() }));
vi.mock("@/components/liquid-glass/glass-counter", () => ({ GlassCounter: ({ value }: { value: number }) => <i data-testid="contador">{value}</i> }));

const { DayHero } = await import("@/features/appointments/DayHero");
const briefing = { mood: "neutral" as const, lines: ["Dia tranquilo."], active: 0, allDone: false, morning: false };
const hero = <DayHero briefing={briefing} isToday receivedCents={5000} forecastCents={12000} />;

beforeEach(() => {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: q.includes("hover"), addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  setGlass(false);
  hidden = false;
  vi.restoreAllMocks();
});

describe("ganhos do dia", () => {
  it("sem a chave, não é vidro nem baixa o contador", () => {
    render(hero);
    expect(screen.getByRole("region", { name: "Ganhos de hoje" })).not.toHaveAttribute("data-glass-host");
    expect(screen.queryByTestId("contador")).toBeNull();
  });
  it("com a chave, vira vidro e o recebido rola", async () => {
    setGlass(true);
    render(hero);
    expect(screen.getByRole("region", { name: "Ganhos de hoje" })).toHaveAttribute("data-glass-host");
    expect(await screen.findByTestId("contador")).toHaveTextContent("50");
  });
  it("com valores escondidos, nenhum número aparece", () => {
    setGlass(true);
    hidden = true;
    render(hero);
    expect(screen.queryByTestId("contador")).toBeNull();
    expect(screen.getByRole("region", { name: "Ganhos de hoje" })).not.toHaveTextContent(/50|120/);
  });
});

describe("faixas", () => {
  it("fim do teste em vidro, com Assinar", () => {
    setGlass(true);
    const { container } = render(<TopBanner text="Seu teste grátis acaba hoje." cta="Assinar" icon="hourglass" />);
    expect(container.querySelector(".faixa-vidro[data-glass-host]")).toHaveTextContent("Seu teste grátis acaba hoje.");
    expect(screen.getByRole("link", { name: "Assinar" })).toHaveAttribute("href", "/assinar");
  });
  it("as outras faixas não mudam", () => {
    setGlass(true);
    const { container } = render(<TopBanner text="Conta só para consulta." cta={null} tone="stop" />);
    expect(container.querySelector("[data-glass-host]")).toBeNull();
    expect(screen.getByRole("alert")).toBeInTheDocument();
  });
  it("sem internet flutua em vidro e guarda o espaço dela no topo", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const { container } = render(<OfflineBanner />);
    expect(container.querySelector("[data-glass-host]")).toBeNull();
    act(() => setGlass(true));
    expect(screen.getByRole("status")).toHaveTextContent("Você está sem internet");
    expect(container.querySelector(".faixa-vidro[data-glass-host]")).not.toBeNull();
    expect(document.documentElement.style.getPropertyValue("--faixa-net")).not.toBe("");
    act(() => setGlass(false));
    expect(document.documentElement.style.getPropertyValue("--faixa-net")).toBe("");
  });
});

describe("meta e dicas", () => {
  const progress = { pct: 65, reached: false, missingCents: 175000, visitsLeft: 20 };
  it("a meta em vidro mantém nome e valor", () => {
    setGlass(true);
    const { container } = render(<GoalBar goalCents={500000} progress={progress} />);
    expect(screen.getByRole("progressbar", { name: "Meta do mês" })).toHaveAttribute("aria-valuenow", "65");
    expect(container.querySelector(".meta-liquido[data-glass-host]")).not.toBeNull();
  });
  it("em Onde sobra horário, a dica de vidro troca o title do navegador", () => {
    setGlass(true);
    render(<FreeHeat heat={[{ weekday: 3, shift: "manha", pct: 40 }]} />);
    expect(screen.getByLabelText("Qua de manhã: 40% ocupado")).not.toHaveAttribute("title");
  });
});
