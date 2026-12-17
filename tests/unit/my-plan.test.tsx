import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace: vi.fn() }) }));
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
const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn(), problem: vi.fn() }));
vi.mock("@/components/feedback/toast", () => ({ notify: toast }));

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
  retentionOfferUsed: false,
  readOnlyUntil: null,
  trialEndsAt: null,
  readOnlyReason: null,
  cancelAtPeriodEnd: false,
  defaultPayerEmail: "dona@exemplo.test",
};

beforeEach(() => vi.clearAllMocks());

describe("Meu plano (variação A)", () => {
  it("cobrança desligada no Individual: plano, grátis até 31/12 e a lista com o seu plano marcado", () => {
    render(<MyPlan view={off} />);
    const now = screen.getByRole("region", { name: "Seu plano agora" });
    expect(within(now).getByText("Individual")).toBeInTheDocument();
    expect(within(now).getByText("Grátis até 31/12")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Individual, seu plano. Ver detalhes" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Empresa. Ver detalhes" })).toHaveTextContent("a partir de");
    expect(screen.getByRole("button", { name: "Agenda automática. Ver detalhes" })).toHaveTextContent("Em breve");
  });

  it("anual troca os preços da lista", async () => {
    render(<MyPlan view={off} />);
    expect(screen.getByRole("button", { name: /^Individual/ })).toHaveTextContent("R$ 39,90/mês");
    await userEvent.click(screen.getByRole("radio", { name: "Anual −2 meses" }));
    expect(screen.getByRole("button", { name: /^Individual/ })).toHaveTextContent("R$ 399,00/ano");
  });

  it("Mudar para Empresa troca de graça pelo servidor e atualiza a tela", async () => {
    setFree.mockResolvedValue({ ok: true, data: undefined });
    render(<MyPlan view={off} />);
    await userEvent.click(screen.getByRole("button", { name: "Empresa. Ver detalhes" }));
    await userEvent.click(await screen.findByRole("button", { name: "Mudar para Empresa" }));
    await waitFor(() => expect(setFree).toHaveBeenCalledWith({ kind: "empresa" }));
    expect(toast.success).toHaveBeenCalledWith("Agora você está no Empresa");
    expect(refresh).toHaveBeenCalled();
  });

  it("voltar ao Individual com equipe: explica e leva à Equipe, sem desativar ninguém", async () => {
    setFree.mockResolvedValue({ ok: false, code: "BILLING_SEATS_EXCEED", field: "3" });
    render(<MyPlan view={{ ...off, accountPlan: "empresa" }} />);
    await userEvent.click(screen.getByRole("button", { name: "Individual. Ver detalhes" }));
    await userEvent.click(await screen.findByRole("button", { name: "Mudar para Individual" }));
    expect(await screen.findByText(/Sua equipe tem 3 pessoas/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver minha equipe" })).toHaveAttribute("href", "/equipe");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("erro inesperado vira toast com tentar de novo", async () => {
    setFree.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    render(<MyPlan view={off} />);
    await userEvent.click(screen.getByRole("button", { name: "Empresa. Ver detalhes" }));
    await userEvent.click(await screen.findByRole("button", { name: "Mudar para Empresa" }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("UNKNOWN", expect.any(Function)));
  });

  it("cobrança ligada e ativa: o cartão de sempre no topo e a folha só informa", async () => {
    render(
      <MyPlan
        view={{
          ...off,
          state: "active",
          planId: "individual",
          interval: "month",
          amountCents: 3990,
          nextPaymentAt: "2027-01-04T12:00:00.000Z",
          currentPeriodEnd: "2027-01-04T12:00:00.000Z",
        }}
      />,
    );
    expect(screen.getByText("Próxima cobrança")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar assinatura" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Empresa. Ver detalhes" }));
    await screen.findByRole("radiogroup", { name: "Tamanho da equipe" });
    expect(screen.queryByRole("button", { name: "Mudar para Empresa" })).toBeNull();
  });
});
