import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/features/billing/actions", () => ({
  startSubscriptionAction: vi.fn(),
  switchToYearlyAction: vi.fn(),
  changePlanAction: vi.fn(),
  syncMySubscriptionAction: vi.fn(),
}));
const problem = vi.fn();
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: (...a: unknown[]) => problem(...a), success: vi.fn(), problem: vi.fn() },
}));

import * as actions from "@/features/billing/actions";
import { PayPage } from "@/features/billing/ui/PayPage";

const view = (o: Partial<PlanView> = {}): PlanView => ({
  accountPlan: "individual",
  state: "trial",
  planId: null,
  interval: null,
  amountCents: null,
  nextPaymentAt: null,
  currentPeriodEnd: null,
  autoAgenda: false,
  courtesyUntil: null,
  retentionOfferUsed: false,
  readOnlyUntil: null,
  trialEndsAt: "2027-01-08T02:59:59.999Z",
  readOnlyReason: null,
  cancelAtPeriodEnd: false,
  defaultPayerEmail: "dona@teste.local",
  ...o,
});
const active = (o: Partial<PlanView> = {}) =>
  view({ state: "active", planId: "individual", interval: "month", amountCents: 3990, nextPaymentAt: "2027-01-08T03:00:00.000Z", ...o });

type Props = Parameters<typeof PayPage>[0];
const props = (o: Partial<Props> = {}): Props => ({
  native: false,
  logged: true,
  owner: true,
  accountClosed: false,
  open: true,
  returned: false,
  view: view(),
  choice: null,
  chargeDay: "08/01/2027",
  ...o,
});
const show = (o: Partial<Props> = {}) => render(<PayPage {...props(o)} />);
const text = () => document.body.textContent ?? "";
const APP_UA = "Mozilla/5.0 (Linux; Android 15) BubblyApp/1.0";

beforeEach(() => {
  vi.clearAllMocks();
  // A folha de ajuste escolhe o lado pela largura
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => vi.restoreAllMocks());

describe("PayPage", () => {
  it("visitante: vê o preço e vai ao login com o plano na URL", async () => {
    show({ logged: false, owner: false, view: null });
    expect(screen.getByRole("link", { name: "Criar conta ou entrar" })).toHaveAttribute("href", "/login?plano=individual&ia=0&periodo=m");
    expect(text()).toContain("39,90");
    expect(text()).toContain("Primeira cobrança em 08/01/2027");
    await userEvent.click(screen.getByRole("radio", { name: /Anual/ }));
    expect(screen.getByRole("link", { name: "Criar conta ou entrar" })).toHaveAttribute("href", "/login?plano=individual&ia=0&periodo=a");
    expect(text()).toContain("33,25");
    expect(text()).toContain("399,00 por ano");
  });

  it("escolher no teste: não paga hoje e cadastra o cartão", async () => {
    vi.mocked(actions.startSubscriptionAction).mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE" });
    show();
    expect(text()).toContain("Primeira cobrança em 08/01/2027");
    expect(text()).toContain("Hoje você não paga nada.");
    await userEvent.click(screen.getByRole("button", { name: "Cadastrar cartão" }));
    expect(actions.startSubscriptionAction).toHaveBeenCalledWith({
      planId: "individual",
      interval: "month",
      autoAgenda: false,
      payerEmail: "dona@teste.local",
    });
    expect(problem).toHaveBeenCalled();
  });

  it("escolher sem teste: cobra hoje", () => {
    show({ view: view({ state: "none", trialEndsAt: null }), chargeDay: null });
    expect(text()).toContain("Primeira cobrança hoje");
    expect(text()).not.toContain("Hoje você não paga nada.");
    expect(screen.getByRole("button", { name: "Pagar com cartão" })).toBeEnabled();
  });

  it("começa no período que veio do site", () => {
    show({ choice: { planId: "individual", interval: "year", autoAgenda: false } });
    expect(screen.getByRole("radio", { name: /Anual/ })).toHaveAttribute("aria-checked", "true");
  });

  const noSale = () => {
    expect(screen.queryByRole("link")).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
    expect(text()).not.toContain("R$");
    expect(screen.getByText("Esta página não abre no aplicativo")).toBeInTheDocument();
  };

  it("no aplicativo da loja: sem preço, link nem botão", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(APP_UA);
    show({ native: true });
    noSale();
  });

  it("o servidor não viu o aplicativo (service worker antigo): o aparelho manda", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue(APP_UA);
    show({ native: false, logged: false, owner: false, view: null });
    noSale();
  });

  it("cadastro fechado", () => {
    show({ open: false });
    expect(text()).toContain("O Bubbly está grátis");
    expect(text()).toContain("O cadastro do pagamento abre em breve.");
    expect(text()).not.toContain("R$");
  });

  it.each([
    ["não é dona", { owner: false, view: null }, "Só quem criou o estabelecimento pode assinar"],
    ["conta encerrada", { accountClosed: true }, "Sua conta está encerrada"],
    ["cortesia", { view: view({ state: "courtesy" }) }, "Sua conta está em cortesia"],
  ] as const)("%s: explica e não vende", (_, over, title) => {
    show(over);
    expect(screen.getByRole("heading", { name: title })).toBeInTheDocument();
    expect(text()).not.toContain("R$");
    expect(screen.getByRole("link", { name: "Ir para o Bubbly" })).toHaveAttribute("href", "/agenda");
  });

  it("voltou do pagamento: confirma e, ativado, leva ao Bubbly", () => {
    const { rerender } = show({ returned: true, view: view({ state: "pending" }) });
    expect(screen.getByRole("status")).toHaveTextContent("Confirmando o pagamento…");
    // Desistiu no Mercado Pago e voltou pelo link de lá: não fica preso na espera
    expect(screen.getByRole("link", { name: "Não terminou o cadastro? Continuar" })).toHaveAttribute("href", "/assinar");
    rerender(<PayPage {...props({ returned: true, view: active() })} />);
    expect(screen.getByRole("heading", { name: "Tudo certo" })).toBeInTheDocument();
    expect(text()).toContain("A primeira cobrança é em 08/01/2027.");
    expect(screen.getByRole("link", { name: "Ir para o Bubbly" })).toHaveAttribute("href", "/agenda");
  });

  it("assinante mensal: mudar para anual, ajustar e ver o plano", () => {
    show({ view: active() });
    expect(screen.getByRole("button", { name: "Mudar para anual" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ajustar plano" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver meu plano" })).toHaveAttribute("href", "/ajustes/plano");
    expect(text()).toContain("Primeira cobrança");
    expect(text()).toContain("399,00 por ano, com 2 meses grátis");
  });

  it("assinante anual: não oferece mudar para anual", () => {
    show({ view: active({ interval: "year", amountCents: 39900, trialEndsAt: null }) });
    expect(screen.queryByRole("button", { name: "Mudar para anual" })).toBeNull();
    expect(text()).toContain("Próxima cobrança");
  });

  it("cancelada com período em curso: mostra até quando vale e não oferece troca", () => {
    show({ view: active({ cancelAtPeriodEnd: true, nextPaymentAt: null, currentPeriodEnd: "2027-02-10T12:00:00Z" }) });
    expect(text()).toContain("10/02/2027");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("cobrança recusada: leva ao Mercado Pago", () => {
    show({ view: active({ state: "past_due" }) });
    expect(screen.getByRole("link", { name: /Trocar cartão no Mercado Pago/ })).toBeInTheDocument();
  });
});
