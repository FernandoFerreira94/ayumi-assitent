import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";

const refresh = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace }) }));
vi.mock("@/features/salon/actions", () => ({ exportMyData: vi.fn(), deleteAccount: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("@/features/billing/actions", () => ({
  startSubscriptionAction: vi.fn(),
  changePlanAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  acceptRetentionOfferAction: vi.fn(),
  switchToYearlyAction: vi.fn(),
  syncMySubscriptionAction: vi.fn(),
  restartAccountAction: vi.fn(),
}));
// Empresa saiu de venda no lançamento (sellable: false) e a Agenda automática está "Em breve"; estes testes exercitam
// as folhas com todas as faixas à venda e a Agenda ligada, para o dia em que elas voltarem
vi.mock("@/features/billing/plans.json", async (orig) => {
  const mod = await orig<{ default: { plans: object[] } }>();
  return {
    default: { ...mod.default, autoAgendaAvailable: true, plans: mod.default.plans.map((p) => ({ ...p, sellable: true })) },
  };
});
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
import { AccountClosed } from "@/features/billing/ui/AccountClosed";
import { PlanConfirming } from "@/features/billing/ui/PlanConfirming";
import { planStatusLine } from "@/features/billing/ui/status-line";
import { LAUNCH_TRIAL_END } from "@/features/billing/trial";
import { TrialBanner } from "@/features/shell/TrialBanner";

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
  accountPlan: "individual",
  state: "none",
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
const active: PlanView = {
  ...base,
  state: "active",
  planId: "individual",
  interval: "month",
  amountCents: 3990,
  nextPaymentAt: "2027-01-04T12:00:00.000Z",
  currentPeriodEnd: "2027-01-04T12:00:00.000Z",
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

  it("assinou no teste: Primeira cobrança no fim dele, no lugar de Próxima cobrança", () => {
    render(
      <PlanCard view={{ ...active, trialEndsAt: LAUNCH_TRIAL_END.toISOString(), nextPaymentAt: "2027-01-08T03:00:00.000Z" }} />,
    );
    expect(screen.getByText("Primeira cobrança")).toBeInTheDocument();
    expect(screen.getByText("08/01/2027")).toBeInTheDocument();
    expect(screen.queryByText("Próxima cobrança")).toBeNull();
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
    render(<PlanCard view={{ ...active, state: "canceled", cancelAtPeriodEnd: true, nextPaymentAt: null }} />);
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

describe("PlanCard: cancelar em 3 etapas", () => {
  const view: PlanView = { ...active, nextPaymentAt: "2027-01-07T12:00:00.000Z", currentPeriodEnd: "2027-01-07T12:00:00.000Z" };
  const open = async (v: PlanView = view) => {
    render(<PlanCard view={v} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancelar assinatura" }));
  };
  const toStep2 = async () => {
    await userEvent.click(screen.getByRole("button", { name: "Não, continuar cancelando" }));
    await screen.findByText("O que fez você querer sair?");
  };

  it("etapa 1: oferta de 14 dias com a cobrança de hoje e a nova data, sem cancelar nada", async () => {
    await open();
    expect(await screen.findByText("Etapa 1 de 3")).toBeInTheDocument();
    expect(screen.getByText("Antes de ir, fica mais 14 dias por nossa conta?")).toBeInTheDocument();
    expect(screen.getByText("Próxima cobrança hoje")).toBeInTheDocument();
    expect(screen.getByText("07/01")).toBeInTheDocument();
    expect(screen.getByText("21/01, 14 dias depois")).toBeInTheDocument();
    expect(screen.getByText("Grátis")).toBeInTheDocument();
    expect(actions.cancelSubscriptionAction).not.toHaveBeenCalled();
  });

  it("aceitar a oferta mostra 'Que bom que você ficou!' com a nova data e não cancela", async () => {
    vi.mocked(actions.acceptRetentionOfferAction).mockResolvedValue({ ok: true, data: { nextPaymentAt: "2027-01-21T12:00:00.000Z" } });
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Quero os 14 dias grátis" }));
    expect(await screen.findByText("Que bom que você ficou!")).toBeInTheDocument();
    expect(screen.getByText(/Seus 14 dias grátis já começaram/)).toHaveTextContent("21/01");
    expect(screen.getByText("Grátis até 21/01")).toBeInTheDocument();
    expect(screen.getByText("R$ 39,90 por mês")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Voltar para a agenda", hidden: true })).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    expect(actions.cancelSubscriptionAction).not.toHaveBeenCalled();
  });

  it("erro ao aceitar a oferta vai para o toast e libera os botões", async () => {
    vi.mocked(actions.acceptRetentionOfferAction).mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE" });
    await open();
    await userEvent.click(await screen.findByRole("button", { name: "Quero os 14 dias grátis" }));
    await waitFor(() => expect(problem).toHaveBeenCalledWith("BILLING_UNAVAILABLE", expect.anything()));
    expect(screen.getByRole("button", { name: "Quero os 14 dias grátis" })).toBeEnabled();
  });

  it("etapa 2: os 5 motivos; o bloco dos 14 dias só aparece para 'Está caro'", async () => {
    await open();
    await toStep2();
    expect(screen.getByText("Etapa 2 de 3")).toBeInTheDocument();
    expect(screen.getAllByRole("radio")).toHaveLength(5);
    expect(screen.queryByText("Para quem está achando caro")).toBeNull();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: "Vou usar outro sistema" }));
    expect(screen.queryByText("Para quem está achando caro")).toBeNull();
    await userEvent.click(screen.getByRole("radio", { name: "Está caro para mim agora" }));
    expect(screen.getByText("Para quem está achando caro")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Fico com os 14 dias grátis" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Mesmo assim, quero cancelar" })).toBeEnabled();
  });

  it("oferta já usada: pula a etapa 1 e não mostra o bloco dos 14 dias para 'Está caro'", async () => {
    await open({ ...view, retentionOfferUsed: true });
    expect(await screen.findByText("O que fez você querer sair?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Está caro para mim agora" }));
    expect(screen.queryByText("Para quem está achando caro")).toBeNull();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeEnabled();
  });

  it("etapa 3: linha do tempo, novidades desmarcado e 'Mudei de ideia' não cancela", async () => {
    await open();
    await toStep2();
    await userEvent.click(screen.getByRole("radio", { name: "Outro motivo" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText("Tudo certo para cancelar")).toBeInTheDocument();
    expect(screen.getByText("Etapa 3 de 3")).toBeInTheDocument();
    const tl = screen.getByTestId("cancel-timeline");
    expect(tl).toHaveTextContent("Até 07/01");
    expect(tl).toHaveTextContent("De 07/01 a 07/04");
    expect(tl).toHaveTextContent("Depois de 07/04");
    expect(screen.getByRole("switch", { name: "Receber novidades da Bubbly" })).toHaveAttribute("aria-checked", "false");
    await userEvent.click(screen.getByRole("button", { name: "Mudei de ideia, quero ficar" }));
    expect(actions.cancelSubscriptionAction).not.toHaveBeenCalled();
  });

  it("confirmar cancela com o motivo e o opt-in escolhidos e atualiza a tela", async () => {
    vi.mocked(actions.cancelSubscriptionAction).mockResolvedValue({
      ok: true,
      data: { usableUntil: "2027-01-07T12:00:00.000Z", readOnlyUntil: "2027-04-07T12:00:00.000Z" },
    });
    await open();
    await toStep2();
    await userEvent.click(screen.getByRole("radio", { name: "Estou com pouco movimento" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await userEvent.click(await screen.findByRole("switch", { name: "Receber novidades da Bubbly" }));
    const confirm = screen.getAllByRole("button", { name: "Cancelar assinatura" }).at(-1)!;
    await userEvent.click(confirm);
    await waitFor(() =>
      expect(actions.cancelSubscriptionAction).toHaveBeenCalledWith({ reason: "pouco_movimento", marketingOptIn: true }),
    );
    expect(success).toHaveBeenCalledWith("Assinatura cancelada");
    expect(refresh).toHaveBeenCalled();
  });

  it("erro ao cancelar aparece em toast, nunca em branco", async () => {
    vi.mocked(actions.cancelSubscriptionAction).mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE" });
    await open();
    await toStep2();
    await userEvent.click(screen.getByRole("radio", { name: "Outro motivo" }));
    await userEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText("Tudo certo para cancelar");
    await userEvent.click(screen.getAllByRole("button", { name: "Cancelar assinatura" }).at(-1)!);
    await waitFor(() => expect(problem).toHaveBeenCalledWith("BILLING_UNAVAILABLE", expect.anything()));
  });

  it("cancelada: 'continua usando até' vem do fim do período, não da próxima cobrança", () => {
    render(
      <PlanCard
        view={{ ...view, state: "canceled", cancelAtPeriodEnd: true, nextPaymentAt: null, currentPeriodEnd: "2027-01-07T12:00:00.000Z" }}
      />,
    );
    expect(screen.getByText(/Você continua usando até/)).toHaveTextContent("07/01/2027");
  });

  it("em cortesia mostra 'Grátis até' na linha de cobrança", () => {
    render(<PlanCard view={{ ...view, courtesyUntil: "2027-01-21T12:00:00.000Z" }} />);
    expect(screen.getByText("Grátis até")).toBeInTheDocument();
    expect(screen.getByText("21/01/2027")).toBeInTheDocument();
  });
});

describe("PlanCard: ajustar plano", () => {
  it("parte da faixa e da Agenda atuais e manda a troca mantendo a Agenda ligada", async () => {
    vi.mocked(actions.changePlanAction).mockResolvedValue({ ok: true, data: {} });
    render(<PlanCard view={{ ...active, planId: "individual", autoAgenda: true, amountCents: 7980 }} />);
    await userEvent.click(screen.getByRole("button", { name: "Ajustar plano" }));
    await screen.findByText("Salvar ajuste");
    expect(screen.getByRole("switch", { name: "Agenda automática" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("button", { name: "Salvar ajuste" })).toBeDisabled();
    await userEvent.click(screen.getByRole("radio", { name: /Empresa 2 a 3/ }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar ajuste" }));
    await waitFor(() =>
      expect(actions.changePlanAction).toHaveBeenCalledWith({ planId: "empresa_2_3", interval: "month", autoAgenda: true }),
    );
    expect(success).toHaveBeenCalledWith("Plano ajustado");
  });

  it("erro do servidor vira toast", async () => {
    vi.mocked(actions.changePlanAction).mockResolvedValue({ ok: false, code: "BILLING_SEATS_EXCEED" });
    render(<PlanCard view={active} />);
    await userEvent.click(screen.getByRole("button", { name: "Ajustar plano" }));
    await userEvent.click(await screen.findByRole("switch", { name: "Agenda automática" }));
    await userEvent.click(screen.getByRole("button", { name: "Salvar ajuste" }));
    await waitFor(() => expect(problem).toHaveBeenCalledWith("BILLING_SEATS_EXCEED", expect.anything()));
  });
});

describe("PlanSheet: escolher e assinar", () => {
  async function abrir() {
    render(<PlanCard view={base} />);
    await userEvent.click(screen.getByRole("button", { name: "Escolher plano" }));
    await screen.findByText("Escolha seu plano");
  }

  it("escolha vinda do site abre a folha já marcada (faixa, anual e Agenda automática)", async () => {
    render(<PlanCard view={base} choice={{ planId: "empresa_2_3", interval: "year", autoAgenda: true }} />);
    await screen.findByText("Escolha seu plano");
    expect(screen.getByRole("radio", { name: /Empresa 2 a 3/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Anual/ })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("switch", { name: /Agenda automática/ })).toHaveAttribute("aria-checked", "true");
  });

  it("com assinatura ativa a escolha do site não abre a folha", () => {
    render(<PlanCard view={active} choice={{ planId: "empresa_2_3", interval: "year", autoAgenda: true }} />);
    expect(screen.queryByText("Escolha seu plano")).toBeNull();
  });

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
    expect(planStatusLine({ ...base, state: "trial", trialEndsAt: LAUNCH_TRIAL_END.toISOString() })).toBe(
      "Teste grátis até 07/01",
    );
  });
});

describe("Teste grátis (prancha v2)", () => {
  const trial: PlanView = { ...base, state: "trial", trialEndsAt: LAUNCH_TRIAL_END.toISOString() };
  afterEach(() => vi.useRealTimers());

  it("cartão em teste: dias que faltam, data, depois e Escolher plano", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T12:00:00.000Z") });
    render(<PlanCard view={trial} />);
    expect(screen.getByText("Teste grátis")).toBeInTheDocument();
    expect(screen.getByText("Faltam")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("Grátis até")).toBeInTheDocument();
    expect(screen.getByText("07/01/2027")).toBeInTheDocument();
    expect(screen.getByText("A cobrança começa quando você assinar.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Escolher plano" })).toBeInTheDocument();
  });

  it("só consulta vinda do teste: Seu teste grátis acabou e Assinar, sem Reativar", () => {
    render(
      <PlanCard
        view={{
          ...base,
          state: "read_only",
          readOnlyReason: "trial",
          readOnlyUntil: "2027-04-14T03:00:00.000Z",
        }}
      />,
    );
    expect(screen.getByText(/Seu teste grátis acabou/)).toHaveTextContent("14/04");
    expect(screen.getByRole("button", { name: /^Assinar por R\$\s39,90 por mês$/ })).toBeInTheDocument();
    expect(screen.queryByText(/Reativar/)).toBeNull();
  });

  it("faixa: dias que faltam e, no último dia, hoje", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T12:00:00.000Z") });
    const { unmount } = render(<TrialBanner trialEndsAt={LAUNCH_TRIAL_END} lastDay={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Seu teste grátis acaba em 3 dias.");
    expect(screen.getByRole("link", { name: "Assinar" })).toHaveAttribute("href", "/ajustes/plano");
    unmount();
    vi.setSystemTime(new Date("2027-01-07T23:00:00.000Z"));
    render(<TrialBanner trialEndsAt={LAUNCH_TRIAL_END} lastDay />);
    expect(screen.getByRole("status")).toHaveTextContent("Seu teste grátis acaba hoje.");
  });
});

describe("Só consulta e Conta encerrada (prancha)", () => {
  const readOnly: PlanView = {
    ...base,
    state: "read_only",
    planId: "individual",
    interval: "month",
    amountCents: 3990,
    readOnlyUntil: "2027-04-07T03:00:00.000Z",
  };

  it("só consulta: aviso com a data, o que está liberado e pausado, dados e reativar", () => {
    render(<PlanCard view={readOnly} />);
    expect(screen.getByText(/Sua conta está só para consulta até/)).toHaveTextContent("07/04");
    expect(screen.getByText(/Reative até lá e nada se perde/)).toBeInTheDocument();
    expect(screen.getByText("Ver agenda e clientes")).toBeInTheDocument();
    expect(screen.getByText("Liberado")).toBeInTheDocument();
    expect(screen.getByText("Novos agendamentos e link de reservas")).toBeInTheDocument();
    expect(screen.getByText("Pausado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Exportar meus dados/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Apagar meus dados agora/ })).toHaveTextContent("Não dá para desfazer");
    expect(screen.getByRole("button", { name: /^Reativar por R\$\s39,90 por mês$/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver minha agenda" })).toHaveAttribute("href", "/agenda");
    expect(planStatusLine(readOnly)).toBe("Só consulta até 07/04");
  });

  it("reativar assina o plano anterior pelo servidor e segue para o Mercado Pago", async () => {
    vi.mocked(actions.startSubscriptionAction).mockResolvedValue({ ok: true, data: { url: "https://mp.test/x" } });
    const assign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign });
    render(<PlanCard view={readOnly} />);
    await userEvent.click(screen.getByRole("button", { name: /Reativar por/ }));
    await waitFor(() => expect(assign).toHaveBeenCalledWith("https://mp.test/x"));
    expect(actions.startSubscriptionAction).toHaveBeenCalledWith({
      planId: "individual",
      interval: "month",
      autoAgenda: false,
      payerEmail: "dona@exemplo.test",
    });
    vi.unstubAllGlobals();
  });

  it("erro ao reativar aparece e libera o botão", async () => {
    vi.mocked(actions.startSubscriptionAction).mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE" });
    render(<PlanCard view={readOnly} />);
    await userEvent.click(screen.getByRole("button", { name: /Reativar por/ }));
    await waitFor(() => expect(problem).toHaveBeenCalledWith("BILLING_UNAVAILABLE", expect.any(Function)));
    expect(screen.getByRole("button", { name: /Reativar por/ })).toBeEnabled();
  });

  it("recém-voltado do Mercado Pago em só consulta: mostra a confirmação, não o cartão", () => {
    render(<PlanCard view={readOnly} returned />);
    expect(screen.getByRole("status")).toHaveTextContent("Confirmando o pagamento…");
    expect(screen.queryByText("Pausado")).toBeNull();
  });

  it("conta encerrada: textos da prancha e Começar de novo leva à entrada", async () => {
    vi.mocked(actions.restartAccountAction).mockResolvedValue({ ok: true, data: { redirect: "/primeiro-acesso" } });
    render(<AccountClosed closedAt="2027-04-07T03:00:00.000Z" planName="Individual" amountCents={3990} interval="month" />);
    expect(screen.getByText("Sua conta foi encerrada")).toBeInTheDocument();
    expect(screen.getByText(/os dados foram apagados em/)).toHaveTextContent("07/04");
    expect(screen.getByText("Bubbly Individual")).toBeInTheDocument();
    expect(screen.getByText(/^R\$\s39,90 por mês$/)).toBeInTheDocument();
    expect(screen.getByText("Começa do zero")).toBeInTheDocument();
    expect(screen.getByText("Link de reservas novo")).toBeInTheDocument();
    expect(screen.getByText("O antigo não volta a funcionar")).toBeInTheDocument();
    expect(screen.getByText("Pagamentos e notas fiscais, pelo prazo legal")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Falar com o suporte" })).toHaveAttribute("href", expect.stringContaining("mailto:"));
    await userEvent.click(screen.getByRole("button", { name: "Começar de novo" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/primeiro-acesso"));
  });

  it("falha ao começar de novo: erro com tentar de novo e botão liberado", async () => {
    vi.mocked(actions.restartAccountAction).mockResolvedValue({ ok: false, code: "UNKNOWN" });
    render(<AccountClosed closedAt={null} planName="Individual" amountCents={3990} interval="month" />);
    await userEvent.click(screen.getByRole("button", { name: "Começar de novo" }));
    await waitFor(() => expect(problem).toHaveBeenCalledWith("UNKNOWN", expect.any(Function)));
    expect(replace).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Começar de novo" })).toBeEnabled();
  });
});
