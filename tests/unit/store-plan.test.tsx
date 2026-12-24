import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), replace: vi.fn() }) }));
const setFree = vi.hoisted(() => vi.fn());
vi.mock("@/features/billing/free-plan-action", () => ({ setFreePlanAction: setFree }));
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
import { StorePlan } from "@/features/billing/ui/StorePlan";

Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

const FORBIDDEN = /R\$|assinar\b|reativar|escolher plano|mercado pago|grátis até|cartão/i;

const base: PlanView = {
  accountPlan: "individual",
  state: "off",
  planId: "individual",
  interval: "month",
  amountCents: 3990,
  nextPaymentAt: "2027-01-04T12:00:00.000Z",
  currentPeriodEnd: "2027-01-04T12:00:00.000Z",
  autoAgenda: false,
  courtesyUntil: "2027-01-04T12:00:00.000Z",
  retentionOfferUsed: false,
  readOnlyUntil: "2027-04-04T12:00:00.000Z",
  trialEndsAt: "2027-01-07T12:00:00.000Z",
  readOnlyReason: "canceled",
  cancelAtPeriodEnd: false,
  defaultPayerEmail: "dona@exemplo.test",
};

beforeEach(() => vi.clearAllMocks());

describe("Meu plano no app do iPhone", () => {
  const badges: Record<PlanView["state"], string> = {
    off: "Ativo",
    active: "Ativo",
    none: "Ativo",
    courtesy: "Cortesia",
    trial: "Em teste até 07/01",
    pending: "Em confirmação",
    past_due: "Pagamento pendente",
    canceled: "Cancelado",
    read_only: "Só consulta até 04/04",
  };
  for (const [state, badge] of Object.entries(badges) as [PlanView["state"], string][]) {
    it(`${state}: selo "${badge}", sem preço nem convite a assinar`, () => {
      const { container } = render(<StorePlan view={{ ...base, state }} />);
      expect(screen.getByText(badge)).toBeInTheDocument();
      expect(screen.getByText("Individual")).toBeInTheDocument();
      expect(screen.getByText("Clientes, financeiro e pacotes")).toBeInTheDocument();
      expect(container.textContent).not.toMatch(FORBIDDEN);
    });
  }

  it("só consulta: exportar, apagar e ver a agenda", () => {
    render(<StorePlan view={{ ...base, state: "read_only" }} />);
    expect(screen.getByRole("button", { name: /Exportar/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Apagar meus dados/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver minha agenda" })).toHaveAttribute("href", "/agenda");
  });

  it("ativa: cancela pelo fluxo de sempre, sem preço em nenhuma etapa", async () => {
    render(<StorePlan view={{ ...base, state: "active" }} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancelar assinatura" }));
    await screen.findByText("Etapa 1 de 3");
    expect(document.body.textContent).not.toMatch(FORBIDDEN);
  });

  it("cancelamento agendado: até quando usa, sem botão de cancelar", () => {
    render(<StorePlan view={{ ...base, state: "active", cancelAtPeriodEnd: true }} />);
    expect(screen.getByText(/Você continua usando até/)).toHaveTextContent("04/01/2027");
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).toBeNull();
  });

  it("sem cobrança: troca de plano de graça, com o aviso de equipe", async () => {
    setFree.mockResolvedValue({ ok: false, code: "BILLING_SEATS_EXCEED", field: "3" });
    render(<StorePlan view={{ ...base, accountPlan: "empresa" }} />);
    await userEvent.click(screen.getByRole("button", { name: "Mudar para Individual" }));
    await waitFor(() => expect(setFree).toHaveBeenCalledWith({ kind: "individual" }));
    expect(await screen.findByText(/Sua equipe tem 3 pessoas/)).toBeInTheDocument();
  });

  it("escolha vinda do site não abre folha de assinar", () => {
    vi.spyOn(window.navigator, "userAgent", "get").mockReturnValue("iPhone BubblyApp/0.1");
    render(<MyPlan view={{ ...base, state: "none" }} iosStore choice={{ planId: "individual", interval: "month", autoAgenda: false }} />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.textContent).not.toMatch(FORBIDDEN);
    vi.restoreAllMocks();
  });

  it("a primeira pintura do servidor já sai sem preço", () => {
    const html = renderToString(<MyPlan view={{ ...base, state: "none" }} iosStore />);
    expect(html).not.toMatch(FORBIDDEN);
  });
});
