import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/features/billing/actions", () => ({
  startSubscriptionAction: vi.fn(),
  changePlanAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  acceptRetentionOfferAction: vi.fn(),
  switchToYearlyAction: vi.fn(),
  syncMySubscriptionAction: vi.fn(),
  restartAccountAction: vi.fn(),
}));
vi.mock("@/features/salon/actions", () => ({ deleteAccount: vi.fn(), exportMyData: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn(), problem: vi.fn() } }));

import { MyPlan } from "@/features/billing/ui/MyPlan";

// Celular: as folhas são vaul; jsdom não tem captura de ponteiro nem matchMedia
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const off: PlanView = {
  accountPlan: "individual",
  state: "off",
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
  trialEndsAt: null,
  readOnlyReason: null,
  cancelAtPeriodEnd: false,
  defaultPayerEmail: "dona@exemplo.test",
};

beforeEach(() => vi.clearAllMocks());
afterEach(() => vi.restoreAllMocks());

const NOW = "2026-12-26T12:00:00Z";
const SWITCH = /Mudar para|Ajustar plano|Escolher plano/;
const active: PlanView = {
  ...off,
  state: "active",
  planId: "individual",
  interval: "month",
  amountCents: 3990,
  nextPaymentAt: "2027-01-04T12:00:00.000Z",
  currentPeriodEnd: "2027-01-04T12:00:00.000Z",
};
const payLinks = () => screen.queryAllByRole("link").filter((l) => l.getAttribute("href")?.startsWith("/assinar"));

describe("Meu plano (variação A)", () => {
  it("cobrança desligada no Individual: plano, grátis até 31/12 e a lista com o seu plano marcado", () => {
    render(<MyPlan serverNow={NOW} view={off} />);
    const now = screen.getByRole("region", { name: "Seu plano agora" });
    expect(within(now).getByText("Individual")).toBeInTheDocument();
    expect(within(now).getByText("Grátis até 31/12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Individual, seu plano. Ver detalhes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Empresa. Ver detalhes" })).toHaveTextContent("a partir de");
    expect(screen.getByRole("button", { name: "Agenda automática. Ver detalhes" })).toHaveTextContent("Em breve");
  });

  it("anual troca os preços da lista", async () => {
    render(<MyPlan serverNow={NOW} view={off} />);
    expect(screen.getByRole("button", { name: /^Individual/ })).toHaveTextContent("R$ 39,90/mês");
    await userEvent.click(screen.getByRole("radio", { name: "Anual −2 meses" }));
    expect(screen.getByRole("button", { name: /^Individual/ })).toHaveTextContent("R$ 399,00/ano");
  });

  for (const state of ["off", "courtesy", "trial", "none", "pending", "active", "past_due", "canceled", "read_only"] as const) {
    it(`${state}: a tela não troca de plano por botão`, async () => {
      for (const name of [/^Individual/, /^Empresa/]) {
        const { unmount } = render(<MyPlan serverNow={NOW} view={{ ...active, state }} checkoutOpen />);
        expect(screen.queryByRole("button", { name: SWITCH })).toBeNull();
        await userEvent.click(screen.getByRole("button", { name }));
        await screen.findByRole("dialog");
        expect(screen.queryByRole("button", { name: SWITCH })).toBeNull();
        unmount();
      }
    });
  }

  for (const state of ["trial", "none"] as const) {
    it(`${state}: Cadastrar pagamento leva a /assinar`, () => {
      render(<MyPlan serverNow={NOW} view={{ ...off, state }} checkoutOpen />);
      expect(screen.getByRole("link", { name: "Cadastrar pagamento" })).toHaveAttribute("href", "/assinar");
    });
  }

  const closed: [string, PlanView][] = [
    ["teste", { ...off, state: "trial", trialEndsAt: "2027-01-08T02:59:59.999Z" }],
    ["ativa", active],
    ["só consulta", { ...off, state: "read_only", readOnlyReason: "canceled", planId: "individual", interval: "month" }],
  ];
  for (const [name, view] of closed) {
    it(`cadastro fechado (${name}): nenhum link para /assinar`, () => {
      render(<MyPlan serverNow={NOW} view={view} checkoutOpen={false} />);
      expect(payLinks()).toEqual([]);
    });
  }

  it("cortesia: nenhum link para /assinar", () => {
    render(<MyPlan serverNow={NOW} view={{ ...off, state: "courtesy" }} checkoutOpen />);
    expect(payLinks()).toEqual([]);
  });

  it("pendente: cadastro não concluído e Continuar, sem ficar girando", () => {
    render(<MyPlan serverNow={NOW} view={{ ...off, state: "pending" }} checkoutOpen />);
    expect(screen.getByText("Cadastro do pagamento não concluído")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Continuar" })).toHaveAttribute("href", "/assinar");
    expect(screen.queryByText(/Confirmando o pagamento/)).toBeNull();
  });

  it("ativa: Mudar plano ou período leva a /assinar e o cancelar segue", () => {
    render(<MyPlan serverNow={NOW} view={active} checkoutOpen />);
    expect(screen.getByRole("link", { name: "Mudar plano ou período" })).toHaveAttribute("href", "/assinar");
    expect(screen.getByRole("button", { name: "Cancelar assinatura" })).toBeInTheDocument();
  });

  for (const [reason, label] of [["trial", "Assinar"], ["canceled", "Reativar"]] as const) {
    it(`só consulta (${reason}): ${label} leva a /assinar com o plano anterior; exportar e apagar seguem`, () => {
      const view: PlanView = { ...off, state: "read_only", readOnlyReason: reason, planId: "individual", interval: "year" };
      render(<MyPlan serverNow={NOW} view={view} checkoutOpen />);
      expect(screen.getByRole("link", { name: label })).toHaveAttribute("href", "/assinar?plano=individual&ia=0&periodo=a");
      expect(screen.getByRole("button", { name: /Exportar/ })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Apagar meus dados/ })).toBeInTheDocument();
    });
  }

  const openSheet = async (name: RegExp) => {
    await userEvent.click(screen.getByRole("button", { name }));
    return screen.findByRole("dialog");
  };

  it("folha no teste: Assinar este plano abre o pagamento no plano e período escolhidos", async () => {
    render(<MyPlan serverNow={NOW} view={{ ...off, state: "trial" }} checkoutOpen />);
    await userEvent.click(screen.getByRole("radio", { name: "Anual −2 meses" }));
    const sheet = await openSheet(/^Individual/);
    expect(within(sheet).getByRole("link", { name: "Assinar este plano" })).toHaveAttribute("href", "/assinar?plano=individual&ia=0&periodo=a");
  });

  it("folha do Empresa em conta Empresa: leva a faixa escolhida", async () => {
    render(<MyPlan serverNow={NOW} view={{ ...off, accountPlan: "empresa", state: "trial" }} checkoutOpen />);
    const sheet = await openSheet(/^Empresa/);
    await userEvent.click(within(sheet).getByRole("radio", { name: "4 a 6" }));
    expect(within(sheet).getByRole("link", { name: "Assinar este plano" })).toHaveAttribute("href", "/assinar?plano=empresa_4_6&ia=0&periodo=m");
  });

  it("folha de quem já assina: Mudar plano ou período", async () => {
    render(<MyPlan serverNow={NOW} view={active} checkoutOpen />);
    const sheet = await openSheet(/^Individual/);
    expect(within(sheet).getByRole("link", { name: "Mudar plano ou período" })).toHaveAttribute("href", "/assinar");
  });

  const noLink: [string, PlanView, RegExp, boolean][] = [
    ["cadastro fechado", { ...off, state: "trial" }, /^Individual/, false],
    ["cortesia", { ...off, state: "courtesy" }, /^Individual/, true],
    ["atrasada", { ...active, state: "past_due" }, /^Individual/, true],
    ["cancelamento agendado", { ...active, cancelAtPeriodEnd: true }, /^Individual/, true],
    ["Agenda automática", { ...off, state: "trial" }, /^Agenda automática/, true],
    ["Empresa em conta Individual", { ...off, state: "trial" }, /^Empresa/, true],
  ];
  for (const [name, view, row, open] of noLink) {
    it(`folha sem link: ${name}`, async () => {
      render(<MyPlan serverNow={NOW} view={view} checkoutOpen={open} />);
      const sheet = await openSheet(row);
      expect(within(sheet).queryByRole("link", { name: /Assinar|Mudar/ })).toBeNull();
    });
  }

  const device = (ua: string) => vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue(ua);

  for (const state of ["trial", "none", "pending", "canceled", "read_only"] as const) {
    it(`app Android (${state}): só "Assine pelo nosso site.", sem link nem preço`, () => {
      device("Android BubblyApp/0.1");
      const { container } = render(<MyPlan serverNow={NOW} view={{ ...active, state }} checkoutOpen native />);
      expect(screen.getByText("Assine pelo nosso site.")).toBeInTheDocument();
      expect(payLinks()).toEqual([]);
      expect(container.textContent).not.toContain("R$");
      expect(screen.queryByRole("button", { name: SWITCH })).toBeNull();
    });

    it(`app iPhone (${state}): sem convite, link nem preço`, () => {
      device("iPhone BubblyApp/0.1");
      const { container } = render(<MyPlan serverNow={NOW} view={{ ...active, state }} checkoutOpen iosStore native />);
      expect(container.textContent).not.toMatch(/Assine|R\$/);
      expect(payLinks()).toEqual([]);
    });
  }

  it("app Android reconhecido só no aparelho (o servidor não viu): vale o aparelho", () => {
    device("Android BubblyApp/0.1");
    const { container } = render(<MyPlan serverNow={NOW} view={{ ...off, state: "trial" }} checkoutOpen />);
    expect(screen.getByText("Assine pelo nosso site.")).toBeInTheDocument();
    expect(container.textContent).not.toContain("R$");
  });

  // O service worker tira o "BubblyApp/" do pedido: o servidor manda native=false e só o aparelho sabe
  it("app Android que o servidor não reconheceu: a primeira pintura não traz preço, e o aparelho fica sem preço", () => {
    device("Android BubblyApp/0.1");
    const el = <MyPlan serverNow={NOW} view={{ ...off, state: "trial" }} checkoutOpen />;
    expect(renderToString(el)).not.toContain("R$");
    const { container } = render(el);
    expect(container.textContent).not.toContain("R$");
  });

  it("teste que acaba com a tela aberta: a data da cobrança deixa de ser prometida", () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: new Date(NOW) });
    try {
      const trialEndsAt = "2026-12-28T12:00:00.000Z";
      render(<MyPlan serverNow={NOW} view={{ ...off, state: "trial", trialEndsAt }} checkoutOpen />);
      expect(screen.getByText(/a primeira cobrança é só em 28\/12\/2026/)).toBeInTheDocument();
      act(() => void vi.advanceTimersByTime(3 * 86_400_000));
      expect(screen.getByText("A primeira cobrança é feita hoje, ao cadastrar o cartão.")).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("a primeira pintura do servidor não traz link para /assinar", () => {
    expect(renderToString(<MyPlan serverNow={NOW} view={{ ...off, state: "trial" }} checkoutOpen />)).not.toContain('href="/assinar');
  });
});
