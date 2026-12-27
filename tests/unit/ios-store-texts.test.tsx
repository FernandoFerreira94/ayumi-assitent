import { setGlass } from "@/features/glass/useGlass";
import { act, render, screen } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";
import { DEFAULT_FEATURES } from "@/features/salon/features";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/features/billing/actions", () => ({ restartAccountAction: vi.fn() }));
vi.mock("@/features/salon/actions", () => ({ saveFeatures: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn(), problem: vi.fn() } }));

import { AccountClosed } from "@/features/billing/ui/AccountClosed";
import { ProfilePlanCard } from "@/features/billing/ui/ProfilePlanCard";
import { LaunchNotice } from "@/features/launch/LaunchNotice";
import { FeaturesPanel } from "@/features/salon/FeaturesPanel";
import { TopBanner } from "@/features/shell/TopBanner";
import { SeatUpgradeSheet } from "@/features/team/SeatUpgradeSheet";

Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const FORBIDDEN = /R\$|assinar\b|reativar|escolher plano|mercado pago|grátis até|cartão|ver planos/i;
const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Safari/604.1";

const device = (ua: string) => vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);
const iosApp = () => device(`${SAFARI} BubblyApp/0.1`);
const safari = () => device(SAFARI);
const text = () => document.body.textContent;
afterEach(() => vi.restoreAllMocks());

const view = (state: PlanView["state"]): PlanView => ({
  accountPlan: "individual",
  state,
  planId: null,
  interval: null,
  amountCents: null,
  nextPaymentAt: null,
  currentPeriodEnd: null,
  autoAgenda: false,
  courtesyUntil: null,
  offer: null,
  discountFullCents: null,
  readOnlyUntil: null,
  trialEndsAt: "2027-01-07T12:00:00.000Z",
  readOnlyReason: null,
  cancelAtPeriodEnd: false,
  defaultPayerEmail: "dona@exemplo.test",
});

const seat = (limit: number, billingOn: boolean, canManage = true) => (
  <SeatUpgradeSheet open onOpenChange={() => {}} limit={limit} billingOn={billingOn} canManage={canManage} />
);
const closed = <AccountClosed closedAt={null} planName="Individual" amountCents={3990} interval="month" />;

describe("app do iPhone: telas sem preço nem convite a assinar", () => {
  it("sem vaga e sem cobrança: leva ao suporte, sem trocar de plano nem mostrar preço", async () => {
    iosApp();
    render(seat(1, false));
    expect(await screen.findByRole("link", { name: "Falar com o suporte" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mudar/ })).toBeNull();
    expect(screen.queryByRole("radiogroup")).toBeNull();
    expect(text()).not.toMatch(FORBIDDEN);
  });

  for (const limit of [1, 3, 6, 10]) {
    it(`sem vaga e com cobrança (${limit}): só o aviso`, async () => {
      iosApp();
      render(seat(limit, true));
      expect(await screen.findByText("O plano desta conta não tem vaga para mais uma pessoa.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Entendi" })).toBeInTheDocument();
      expect(screen.queryByRole("link")).toBeNull();
      expect(text()).not.toMatch(FORBIDDEN);
    });
  }

  it("conta encerrada: sem a linha do plano; recomeçar e suporte ficam", () => {
    iosApp();
    render(closed);
    expect(screen.queryByText("Bubbly Individual")).toBeNull();
    expect(screen.getByRole("button", { name: "Começar de novo" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Falar com o suporte" })).toBeInTheDocument();
    expect(text()).not.toMatch(FORBIDDEN);
  });

  it("faixa do teste em vidro: Ver plano", () => {
    iosApp();
    setGlass(true);
    render(<TopBanner text="Seu teste grátis acaba hoje." cta="Assinar" icon="hourglass" />);
    expect(screen.getByRole("link", { name: "Ver plano" })).toHaveAttribute("href", "/ajustes/plano");
    act(() => setGlass(false));
  });

  it("faixa do topo: Ver plano", () => {
    iosApp();
    render(<TopBanner text="Seu teste grátis acaba hoje." cta="Assinar" />);
    expect(screen.getByRole("link", { name: "Ver plano" })).toHaveAttribute("href", "/ajustes/plano");
    expect(text()).not.toMatch(FORBIDDEN);
  });

  it("faixa do topo no Android da loja: Ver plano, sem caminho de pagamento", () => {
    device("Android BubblyApp/0.1");
    render(<TopBanner text="Seu teste grátis acaba hoje." cta="Assinar" />);
    expect(screen.getByRole("link", { name: "Ver plano" })).toHaveAttribute("href", "/ajustes/plano");
  });

  it("Android que o servidor não viu: a primeira pintura não convida a assinar", () => {
    device("Android BubblyApp/0.1");
    const html = renderToString(<TopBanner text="Seu teste grátis acaba hoje." cta="Assinar" />);
    expect(html).toContain("Ver plano");
    expect(html).not.toMatch(/Assinar|\/assinar/);
  });

  for (const [state, badge] of [["off", "Ativo"], ["none", "Ativo"], ["trial", "Em teste até 07/01"]] as const) {
    it(`Meu perfil (${state}): ${badge} e Ver meu plano`, () => {
      iosApp();
      render(<ProfilePlanCard view={view(state)} />);
      expect(screen.getByText(badge)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Ver meu plano" })).toBeInTheDocument();
      expect(text()).not.toMatch(FORBIDDEN);
    });
  }

  it("Recursos: Ver meu plano, sem 'liberado para teste'", () => {
    iosApp();
    render(<FeaturesPanel plan="individual" features={DEFAULT_FEATURES} />);
    expect(screen.getByRole("link", { name: "Ver meu plano" })).toBeInTheDocument();
    expect(text()).not.toMatch(/liberado para teste/i);
    expect(text()).not.toMatch(FORBIDDEN);
  });

  it("aviso de lançamento não aparece", () => {
    iosApp();
    const { container } = render(<LaunchNotice />);
    expect(container).toBeEmptyDOMElement();
  });

  it("a primeira pintura do servidor já sai sem preço", () => {
    const html = [
      <LaunchNotice key="1" iosStore />,
      <TopBanner key="2" text="Conta só para consulta." cta="Reativar" iosStore />,
      <ProfilePlanCard key="3" view={view("off")} iosStore />,
      <FeaturesPanel key="4" plan="individual" features={DEFAULT_FEATURES} iosStore />,
      <AccountClosed key="5" closedAt={null} planName="Individual" amountCents={3990} interval="month" iosStore />,
    ]
      .map((el) => renderToString(el))
      .join("");
    expect(html).not.toMatch(FORBIDDEN);
  });
});

describe("Safari no iPhone e PWA: igual a antes", () => {
  it("folha de vagas com a faixa e o preço", async () => {
    safari();
    render(seat(3, true));
    expect(await screen.findByRole("link", { name: "Mudar para 4 a 6" })).toBeInTheDocument();
    expect(text()).toMatch(/R\$/);
  });

  it("conta encerrada, faixa, perfil, recursos e aviso", () => {
    safari();
    render(
      <>
        {closed}
        <TopBanner text="x" cta="Assinar" />
        <ProfilePlanCard view={view("off")} />
        <FeaturesPanel plan="individual" features={DEFAULT_FEATURES} />
        <LaunchNotice />
      </>,
    );
    expect(screen.getByText("Bubbly Individual")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Assinar" })).toHaveAttribute("href", "/assinar");
    expect(screen.getAllByRole("link", { name: "Ver planos" })).toHaveLength(2);
    expect(screen.getByRole("note")).toHaveTextContent("Grátis até 31/12");
    expect(text()).toContain("liberado para teste");
  });

  it("escolha de vaga com cobrança ainda leva ao pagamento", () => {
    safari();
    render(seat(3, true));
    expect(screen.getByRole("link", { name: "Mudar para 4 a 6" })).toHaveAttribute("href", "/assinar?plano=empresa_4_6&ia=0&periodo=m");
  });
});
