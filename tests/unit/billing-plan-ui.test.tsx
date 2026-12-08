import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace: vi.fn() }) }));
vi.mock("@/features/billing/actions", () => ({
  startSubscriptionAction: vi.fn(),
  changePlanAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  switchToYearlyAction: vi.fn(),
  syncMySubscriptionAction: vi.fn(),
}));
const problem = vi.fn();
const success = vi.fn();
vi.mock("@/components/feedback/toast", () => ({
  notify: {
    error: (...a: unknown[]) => problem(...a),
    success: (...a: unknown[]) => success(...a),
    problem: (...a: unknown[]) => problem(...a),
  },
}));

import * as actions from "@/features/billing/actions";
import { PlanCard } from "@/features/billing/ui/PlanCard";
import { PlanConfirming } from "@/features/billing/ui/PlanConfirming";
import { planStatusLine } from "@/features/billing/ui/status-line";

// Celular: as folhas são vaul; jsdom não tem captura de ponteiro nem matchMedia
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
    addListener() {},
    removeListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const base: PlanView = {
  state: "none",
  planId: null,
  interval: null,
  amountCents: null,
  nextPaymentAt: null,
  cancelAtPeriodEnd: false,
  defaultPayerEmail: "dona@exemplo.test",
};
const active: PlanView = {
  ...base,
  state: "active",
  planId: "individual",
  interval: "month",
  amountCents: 3990,
  nextPaymentAt: "2027-01-04T12:00:00.000Z",
};

beforeEach(() => vi.clearAllMocks());

describe("PlanCard: estados da prancha", () => {
  it("cortesia: tudo liberado, sem cobrança e sem botão de assinar", () => {
    render(<PlanCard view={{ ...base, state: "courtesy" }} />);
    expect(screen.getByText("Cortesia")).toBeInTheDocument();
    expect(screen.getByText("Tudo liberado, sem cobrança.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /assinar|escolher/i })).toBeNull();
  });

  it("sem assinatura: convida a escolher o plano", () => {
    render(<PlanCard view={base} />);
    expect(screen.getByRole("button", { name: "Escolher plano" })).toBeInTheDocument();
  });

  it("ativo: próxima cobrança, valor e cartão pelo Mercado Pago", () => {
    render(<PlanCard view={active} />);
    expect(screen.getByText("Individual · Mensal")).toBeInTheDocument();
    expect(screen.getByText("Assinatura ativa")).toBeInTheDocument();
    expect(screen.getByText("04/01/2027")).toBeInTheDocument();
    expect(screen.getByText("R$ 39,90")).toBeInTheDocument();
    expect(screen.getByText("Cartão pelo Mercado Pago")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Mudar para anual/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancelar assinatura" })).toBeInTheDocument();
  });

  it("ativo anual não oferece mudar para anual", () => {
    render(<PlanCard view={{ ...active, interval: "year", amountCents: 39900 }} />);
    expect(screen.getByText("Individual · Anual")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mudar para anual/ })).toBeNull();
  });

  it("cobrança recusada: avisa e leva ao Mercado Pago para trocar o cartão", () => {
    render(<PlanCard view={{ ...active, state: "past_due" }} />);
    expect(screen.getByText("Não conseguimos cobrar")).toBeInTheDocument();
    expect(screen.getByText("O Mercado Pago tenta de novo nos próximos dias.")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Trocar cartão no Mercado Pago/ });
    expect(link).toHaveAttribute("href", expect.stringContaining("mercadopago.com.br"));
  });

  it("confirmando: spinner e texto de espera", () => {
    render(<PlanCard view={{ ...base, state: "pending" }} />);
    expect(screen.getByRole("status")).toHaveTextContent("Confirmando o pagamento…");
  });

  it("cancelada com período a correr: diz até quando segue usando", () => {
    render(<PlanCard view={{ ...active, state: "canceled", cancelAtPeriodEnd: true }} />);
    expect(screen.getByText("Assinatura cancelada")).toBeInTheDocument();
    expect(screen.getByText(/Você continua usando até/)).toHaveTextContent("04/01/2027");
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).toBeNull();
  });

  it("ativa já cancelada (segue até o fim do período) não mostra o botão de cancelar", () => {
    render(<PlanCard view={{ ...active, cancelAtPeriodEnd: true }} />);
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).toBeNull();
    expect(screen.getByText(/Você continua usando até/)).toBeInTheDocument();
  });
});

describe("PlanCard: cancelar", () => {
  it("pergunta com a data até quando segue usando e cancela só ao confirmar", async () => {
    vi.mocked(actions.cancelSubscriptionAction).mockResolvedValue({ ok: true, data: undefined });
    render(<PlanCard view={active} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancelar assinatura" }));
    expect(await screen.findByText("Cancelar assinatura?")).toBeInTheDocument();
    expect(screen.getByText(/Você continua usando até/)).toHaveTextContent("04/01/2027");
    expect(screen.getByText(/Nada é apagado/)).toBeInTheDocument();
    expect(actions.cancelSubscriptionAction).not.toHaveBeenCalled();
  });

  it("erro da action aparece em toast, nunca em branco", async () => {
    vi.mocked(actions.cancelSubscriptionAction).mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE" });
    render(<PlanCard view={active} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancelar assinatura" }));
    await screen.findByText("Cancelar assinatura?");
    const confirm = screen.getAllByRole("button", { name: "Cancelar assinatura" }).at(-1)!;
    await userEvent.click(confirm);
    await waitFor(() => expect(problem).toHaveBeenCalledWith("BILLING_UNAVAILABLE", expect.anything()));
  });
});

describe("PlanSheet: escolher e assinar", () => {
  async function abrir() {
    render(<PlanCard view={base} />);
    await userEvent.click(screen.getByRole("button", { name: "Escolher plano" }));
    await screen.findByText("Escolha seu plano");
  }

  it("mensal mostra R$ 39,90 e anual mostra R$ 33,25 por mês", async () => {
    await abrir();
    expect(screen.getByTestId("plan-total")).toHaveTextContent("R$ 39,90");
    await userEvent.click(screen.getByRole("radio", { name: /Anual/ }));
    expect(screen.getByTestId("plan-total")).toHaveTextContent("R$ 33,25");
    expect(screen.getByTestId("plan-total")).toHaveTextContent("/mês");
    expect(screen.getByTestId("plan-note")).toHaveTextContent("R$ 399,00 por ano");
  });

  it("Agenda automática é uma chave que soma o valor da faixa ao total", async () => {
    await abrir();
    const sw = screen.getByRole("switch", { name: /Agenda automática/ });
    expect(sw).toHaveAttribute("aria-checked", "false");
    await userEvent.click(sw);
    expect(sw).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("plan-total")).toHaveTextContent("R$ 79,80");
  });

  it("troca de faixa muda o total", async () => {
    await abrir();
    await userEvent.click(screen.getByRole("radio", { name: /Empresa 2 a 3/ }));
    expect(screen.getByTestId("plan-total")).toHaveTextContent("R$ 129,90");
  });

  it("e-mail do Mercado Pago vem preenchido e com fonte de 16px", async () => {
    await abrir();
    const email = screen.getByLabelText("E-mail da sua conta Mercado Pago") as HTMLInputElement;
    expect(email.value).toBe("dona@exemplo.test");
    expect(email.className).toMatch(/text-base|text-\[16px\]/);
  });

  it("assinar manda a escolha ao servidor, mostra o carregando e vai para a página do Mercado Pago", async () => {
    let finish!: (v: Awaited<ReturnType<typeof actions.startSubscriptionAction>>) => void;
    vi.mocked(actions.startSubscriptionAction).mockReturnValue(new Promise((r) => (finish = r)));
    const go = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign: go });
    await abrir();
    await userEvent.click(screen.getByRole("button", { name: "Assinar com Mercado Pago" }));
    expect(actions.startSubscriptionAction).toHaveBeenCalledWith({
      planId: "individual",
      interval: "month",
      autoAgenda: false,
      payerEmail: "dona@exemplo.test",
    });
    expect(screen.getByRole("button", { name: /Abrindo o Mercado Pago/ })).toBeDisabled();
    await act(async () => finish({ ok: true, data: { url: "https://mp.test/checkout" } }));
    expect(go).toHaveBeenCalledWith("https://mp.test/checkout");
    vi.unstubAllGlobals();
  });

  it("erro ao assinar aparece em toast e libera o botão", async () => {
    vi.mocked(actions.startSubscriptionAction).mockResolvedValue({ ok: false, code: "BILLING_SEATS_EXCEED" });
    await abrir();
    await userEvent.click(screen.getByRole("button", { name: "Assinar com Mercado Pago" }));
    await waitFor(() => expect(problem).toHaveBeenCalledWith("BILLING_SEATS_EXCEED", expect.anything()));
    expect(screen.getByRole("button", { name: "Assinar com Mercado Pago" })).toBeEnabled();
  });
});

describe("PlanConfirming", () => {
  afterEach(() => vi.useRealTimers());

  it("a cada 4 s relê a assinatura e atualiza a tela quando ela ativa", async () => {
    vi.useFakeTimers();
    vi.mocked(actions.syncMySubscriptionAction)
      .mockResolvedValueOnce({ ok: true, data: { ...base, state: "pending" } })
      .mockResolvedValueOnce({ ok: true, data: active });
    render(<PlanConfirming poll />);
    expect(screen.getByRole("status")).toHaveTextContent("Confirmando o pagamento…");
    await act(async () => void (await vi.advanceTimersByTimeAsync(4000)));
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => void (await vi.advanceTimersByTimeAsync(4000)));
    expect(actions.syncMySubscriptionAction).toHaveBeenCalledTimes(2);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("desiste depois de 60 s e avisa que pode fechar", async () => {
    vi.useFakeTimers();
    vi.mocked(actions.syncMySubscriptionAction).mockResolvedValue({ ok: true, data: { ...base, state: "pending" } });
    render(<PlanConfirming poll />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(70_000)));
    expect(vi.mocked(actions.syncMySubscriptionAction).mock.calls.length).toBeLessThanOrEqual(15);
    expect(screen.getByText(/Pode fechar/)).toBeInTheDocument();
  });

  it("sem poll (não voltou do MP) não consulta nada", async () => {
    vi.useFakeTimers();
    render(<PlanConfirming poll={false} />);
    await act(async () => void (await vi.advanceTimersByTimeAsync(10_000)));
    expect(actions.syncMySubscriptionAction).not.toHaveBeenCalled();
  });
});

describe("planStatusLine (linha de Ajustes)", () => {
  it("resume cada estado", () => {
    expect(planStatusLine({ ...base, state: "courtesy" })).toBe("Cortesia");
    expect(planStatusLine(base)).toBe("Escolher plano");
    expect(planStatusLine(active)).toBe("Individual · Ativo");
    expect(planStatusLine({ ...active, state: "past_due" })).toBe("Individual · Cobrança recusada");
    expect(planStatusLine({ ...base, state: "pending" })).toBe("Confirmando o pagamento");
    expect(planStatusLine({ ...active, state: "canceled" })).toBe("Individual · Cancelado");
  });
});
