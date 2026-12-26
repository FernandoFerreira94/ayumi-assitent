import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { renderToString } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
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
  saveCancelFeedbackAction: vi.fn(),
}));
vi.mock("@/components/liquid-glass/glass-layer", () => ({
  GlassLayer: () => null,
  GlassSwap: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/features/salon/actions", () => ({ deleteAccount: vi.fn(), exportMyData: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn(), problem: vi.fn() } }));

import * as actions from "@/features/billing/actions";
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
  offer: { fullCents: 3990, discountedCents: 3391 },
  discountFullCents: null,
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
    pending: "Cadastro não concluído",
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

  for (const [store, android] of [["iPhone", false], ["Android", true]] as const) {
    it(`${store}: cancelar sem preço em nenhuma etapa; desconto só citado no Android`, async () => {
      const animate = Element.prototype.animate;
      Element.prototype.animate = vi.fn(() => ({ onfinish: null, cancel: vi.fn(), updatePlaybackRate: vi.fn() })) as unknown as typeof animate;
      vi.mocked(actions.cancelSubscriptionAction).mockResolvedValue({
        ok: true,
        data: { usableUntil: "2027-01-04T12:00:00.000Z", readOnlyUntil: "2027-04-04T12:00:00.000Z" },
      });
      const clean = () => expect(document.body.textContent).not.toMatch(FORBIDDEN);

      render(<StorePlan view={{ ...base, state: "active" }} android={android} />);
      await userEvent.click(screen.getByRole("button", { name: "Cancelar assinatura" }));
      const hold = await screen.findByRole("button", { name: "Segure para cancelar" });
      clean();
      for (let i = 0; i < 2; i++) {
        fireEvent.pointerDown(hold, { button: 0 });
        fireEvent.pointerUp(hold);
      }
      await userEvent.click(await screen.findByRole("button", { name: "Quero ouvir a proposta" }));
      clean();
      expect(document.body.textContent).toContain("14 dias grátis");
      if (android) expect(document.body.textContent).toContain("15% de desconto na próxima mensalidade");
      else expect(document.body.textContent).not.toMatch(/desconto|15%/);
      await userEvent.click(screen.getByRole("button", { name: "Continuar com o cancelamento" }));
      await screen.findByText("Quer contar o motivo? (opcional)");
      clean();
      Element.prototype.animate = animate;
    });
  }

  it("cancelamento agendado: até quando usa, sem botão de cancelar", () => {
    render(<StorePlan view={{ ...base, state: "active", cancelAtPeriodEnd: true }} />);
    expect(screen.getByText(/Você continua usando até/)).toHaveTextContent("04/01/2027");
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).toBeNull();
  });

  for (const state of Object.keys(badges) as PlanView["state"][]) {
    it(`${state}: não troca de plano`, () => {
      render(<StorePlan view={{ ...base, state, accountPlan: "empresa" }} />);
      expect(screen.queryByRole("button", { name: /Mudar para|Ajustar plano|Escolher plano/ })).toBeNull();
    });
  }

  for (const state of ["off", "courtesy", "active", "past_due"] as const) {
    it(`Android (${state}): nada a assinar, nada de convite`, () => {
      render(<StorePlan view={{ ...base, state }} android />);
      expect(screen.queryByText("Assine pelo nosso site.")).toBeNull();
    });
  }

  it("Android com a assinatura em cancelamento agendado: Assine pelo nosso site.", () => {
    render(<StorePlan view={{ ...base, state: "active", cancelAtPeriodEnd: true }} android />);
    expect(screen.getByText("Assine pelo nosso site.")).toBeInTheDocument();
  });

  it("a primeira pintura do servidor já sai sem preço", () => {
    const html = renderToString(<MyPlan serverNow="2026-12-26T12:00:00Z" view={{ ...base, state: "none" }} iosStore />);
    expect(html).not.toMatch(FORBIDDEN);
  });
});
