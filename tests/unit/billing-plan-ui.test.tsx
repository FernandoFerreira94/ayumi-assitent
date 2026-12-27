import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";

const refresh = vi.fn();
const replace = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh, replace }) }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({
  GlassLayer: () => null,
  GlassSwap: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));
vi.mock("@/features/salon/actions", () => ({ exportMyData: vi.fn(), deleteAccount: vi.fn() }));
vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));
vi.mock("@/features/billing/actions", () => ({
  startSubscriptionAction: vi.fn(),
  changePlanAction: vi.fn(),
  cancelSubscriptionAction: vi.fn(),
  saveCancelFeedbackAction: vi.fn(),
  acceptRetentionOfferAction: vi.fn(),
  switchToYearlyAction: vi.fn(),
  syncMySubscriptionAction: vi.fn(),
  restartAccountAction: vi.fn(),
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
import { AccountClosed } from "@/features/billing/ui/AccountClosed";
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
  offer: null,
  discountFullCents: null,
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

  it("sem assinatura: leva a cadastrar o pagamento, cobrado hoje", () => {
    render(<PlanCard view={base} checkoutOpen />);
    expect(screen.getByRole("link", { name: "Cadastrar pagamento" })).toHaveAttribute("href", "/assinar");
    expect(screen.getByText("A primeira cobrança é feita hoje, ao cadastrar o cartão.")).toBeInTheDocument();
  });

  it("ativo: próxima cobrança, valor e cartão pelo Mercado Pago", () => {
    render(<PlanCard view={active} />);
    expect(screen.getByText("Individual · Mensal")).toBeInTheDocument();
    expect(screen.getByText("Assinatura ativa")).toBeInTheDocument();
    expect(screen.getByText("04/01/2027")).toBeInTheDocument();
    expect(screen.getByText("R$ 39,90")).toBeInTheDocument();
    expect(screen.getByText("Cartão pelo Mercado Pago")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mudar para anual|Ajustar plano/ })).toBeNull();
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

  it("cobrança recusada: avisa e leva ao Mercado Pago para trocar o cartão", () => {
    render(<PlanCard view={{ ...active, state: "past_due" }} />);
    expect(screen.getByText("Não conseguimos cobrar")).toBeInTheDocument();
    expect(screen.getByText("O Mercado Pago tenta de novo nos próximos dias.")).toBeInTheDocument();
    const link = screen.getByRole("link", { name: /Trocar cartão no Mercado Pago/ });
    expect(link).toHaveAttribute("href", expect.stringContaining("mercadopago.com.br"));
  });

  it("cancelada com período a correr: diz até quando segue usando", () => {
    render(<PlanCard view={{ ...active, state: "canceled", cancelAtPeriodEnd: true, nextPaymentAt: null }} />);
    expect(screen.getByText("Assinatura cancelada")).toBeInTheDocument();
    expect(screen.getByText(/Você continua usando até/)).toHaveTextContent("04/01/2027");
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).toBeNull();
  });

  it("assinar de novo: leva a /assinar com o plano anterior e diz a data da cobrança", () => {
    render(<PlanCard view={{ ...active, state: "canceled" }} checkoutOpen chargeOn="04/01/2027" />);
    expect(screen.getByRole("link", { name: "Assinar de novo" })).toHaveAttribute("href", "/assinar?plano=individual&ia=0&periodo=m");
    expect(screen.getByText("Se assinar agora, a cobrança só começa em 04/01/2027.")).toBeInTheDocument();
  });

  it("assinar de novo sem período pago (estorno): diz que cobra hoje", () => {
    render(<PlanCard view={{ ...active, state: "canceled" }} checkoutOpen chargeOn={null} />);
    expect(screen.getByText("Ao assinar, a cobrança é feita hoje.")).toBeInTheDocument();
  });

  it("ativa já cancelada (segue até o fim do período) não mostra o botão de cancelar", () => {
    render(<PlanCard view={{ ...active, cancelAtPeriodEnd: true }} />);
    expect(screen.queryByRole("button", { name: "Cancelar assinatura" })).toBeNull();
    expect(screen.getByText(/Você continua usando até/)).toBeInTheDocument();
  });
});

describe("PlanCard: cancelar segurando, convite e proposta", () => {
  const view: PlanView = {
    ...active,
    offer: { fullCents: 3990, discountedCents: 3391 },
    nextPaymentAt: "2027-01-07T12:00:00.000Z",
    currentPeriodEnd: "2027-01-07T12:00:00.000Z",
  };
  const canceled = {
    ok: true as const,
    data: { usableUntil: "2027-01-07T12:00:00.000Z", readOnlyUntil: "2027-04-07T12:00:00.000Z" },
  };
  let animate: typeof Element.prototype.animate;
  beforeEach(() => {
    animate = Element.prototype.animate;
    Element.prototype.animate = vi.fn(() => ({ onfinish: null, cancel: vi.fn(), updatePlaybackRate: vi.fn() })) as unknown as typeof animate;
    vi.mocked(actions.cancelSubscriptionAction).mockResolvedValue(canceled);
    vi.mocked(actions.saveCancelFeedbackAction).mockResolvedValue({ ok: true, data: null });
  });
  afterEach(() => {
    Element.prototype.animate = animate;
  });
  const open = async (v: PlanView = view) => {
    render(<PlanCard view={v} />);
    await userEvent.click(screen.getByRole("button", { name: "Cancelar assinatura" }));
    return screen.findByRole("button", { name: "Segure para cancelar" });
  };
  /** Quem não consegue segurar toca duas vezes. */
  const confirm = (button: HTMLElement) => {
    for (let i = 0; i < 2; i++) {
      fireEvent.pointerDown(button, { button: 0 });
      fireEvent.pointerUp(button);
    }
  };
  const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
  const toInvite = async () => {
    confirm(await open());
    await screen.findByText("Temos uma proposta para você seguir com a gente");
  };
  const toOffer = async () => {
    await toInvite();
    await press("Quero ouvir a proposta");
  };
  const toDone = async () => {
    await toInvite();
    await press("Continuar com o cancelamento");
    await screen.findByText("Assinatura cancelada", { selector: "h2" });
  };

  it("abrir: linha do tempo, sem proposta à vista e sem chamar ação", async () => {
    await open();
    expect(screen.getByText("Quer mesmo cancelar a assinatura?")).toBeInTheDocument();
    const tl = screen.getByTestId("cancel-timeline");
    expect(tl).toHaveTextContent("Até 07/01");
    expect(tl).toHaveTextContent("De 07/01 a 07/04");
    expect(tl).toHaveTextContent("Depois de 07/04");
    expect(document.body.textContent).not.toMatch(/7 dias grátis|15%/);
    expect(actions.cancelSubscriptionAction).not.toHaveBeenCalled();
    expect(actions.acceptRetentionOfferAction).not.toHaveBeenCalled();
  });

  it("segurar com proposta: convite, sem contar a proposta e sem cancelar", async () => {
    await toInvite();
    expect(document.body.textContent).not.toMatch(/7 dias grátis|15%/);
    expect(screen.getByRole("button", { name: "Continuar com o cancelamento" })).toBeInTheDocument();
    expect(actions.cancelSubscriptionAction).not.toHaveBeenCalled();
  });

  it("ouvir: nova data e valores; aceitar mostra 'Que bom que você ficou!' e não cancela", async () => {
    vi.mocked(actions.acceptRetentionOfferAction).mockResolvedValue({ ok: true, data: { nextPaymentAt: "2027-01-14T12:00:00.000Z" } });
    await toOffer();
    expect(screen.getByText("7 dias grátis e 15% de desconto")).toBeInTheDocument();
    expect(screen.getByText("14/01")).toBeInTheDocument();
    expect(screen.getByText("R$ 33,91")).toBeInTheDocument();
    expect(screen.getAllByText("R$ 39,90").length).toBeGreaterThan(0);
    await press("Aceitar a proposta");
    expect(await screen.findByText("Que bom que você ficou!")).toBeInTheDocument();
    const card = screen.getByTestId("stayed-card");
    expect(card).toHaveTextContent("14/01/2027");
    expect(card).toHaveTextContent("R$ 33,91");
    expect(card).toHaveTextContent("R$ 39,90");
    expect(actions.acceptRetentionOfferAction).toHaveBeenCalledOnce();
    expect(actions.cancelSubscriptionAction).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it.each([
    ["no convite", toInvite],
    ["na proposta", toOffer],
  ])("continuar com o cancelamento %s: cancela uma vez, sem argumentos", async (_, go) => {
    await go();
    await press("Continuar com o cancelamento");
    expect(await screen.findByText("Quer contar o motivo? (opcional)")).toBeInTheDocument();
    expect(actions.cancelSubscriptionAction).toHaveBeenCalledExactlyOnceWith();
  });

  it("sem proposta: segurar cancela direto, sem convite", async () => {
    confirm(await open({ ...view, offer: null }));
    expect(await screen.findByText("Quer contar o motivo? (opcional)")).toBeInTheDocument();
    expect(screen.queryByText("Temos uma proposta para você seguir com a gente")).toBeNull();
    expect(actions.cancelSubscriptionAction).toHaveBeenCalledOnce();
  });

  it("concluir sem marcar nada: só fecha e atualiza a tela", async () => {
    await toDone();
    await press("Concluir");
    expect(actions.saveCancelFeedbackAction).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalled();
  });

  it("fechar a folha depois de cancelar, sem dizer o motivo: nada é enviado e a tela se atualiza", async () => {
    await toDone();
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(refresh).toHaveBeenCalled());
    expect(actions.saveCancelFeedbackAction).not.toHaveBeenCalled();
  });

  it("concluir com motivo e novidades envia os dois", async () => {
    await toDone();
    await press("Pouco movimento");
    await userEvent.click(screen.getByRole("switch", { name: "Receber novidades da Bubbly por e-mail" }));
    await press("Concluir");
    await waitFor(() =>
      expect(actions.saveCancelFeedbackAction).toHaveBeenCalledWith({ reason: "pouco_movimento", marketingOptIn: true }),
    );
    await waitFor(() => expect(refresh).toHaveBeenCalled());
  });

  it("falha do envio avisa e não diz que o cancelamento falhou", async () => {
    vi.mocked(actions.saveCancelFeedbackAction).mockResolvedValue({ ok: false, code: "UNKNOWN" });
    await toDone();
    await press("Outro motivo");
    await press("Concluir");
    await waitFor(() => expect(problem).toHaveBeenCalledWith("UNKNOWN", expect.anything()));
    expect(screen.getByText("Assinatura cancelada", { selector: "h2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Concluir" })).toBeEnabled();
  });

  it.each([
    ["cancelar", toInvite, "Continuar com o cancelamento", () => actions.cancelSubscriptionAction],
    ["aceitar", toOffer, "Aceitar a proposta", () => actions.acceptRetentionOfferAction],
  ])("erro ao %s: toast, mesma etapa e botões liberados", async (_, go, name, action) => {
    vi.mocked(action()).mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE" });
    await go();
    await press(name);
    await waitFor(() => expect(problem).toHaveBeenCalledWith("BILLING_UNAVAILABLE", expect.anything()));
    expect(screen.getByRole("button", { name })).toBeEnabled();
  });

  it("dois toques rápidos em cancelar: uma chamada", async () => {
    vi.mocked(actions.cancelSubscriptionAction).mockReturnValue(new Promise(() => {}));
    await toInvite();
    const button = screen.getByRole("button", { name: "Continuar com o cancelamento" });
    // Assíncrono: a confirmação de identidade vem antes da chamada
    await act(async () => {
      button.click();
      button.click();
    });
    expect(actions.cancelSubscriptionAction).toHaveBeenCalledOnce();
  });

  it("com o desconto em curso, mostra o valor desta cobrança e o da seguinte", () => {
    render(<PlanCard view={{ ...view, offer: null, amountCents: 3391, discountFullCents: 3990 }} />);
    expect(screen.getByText("Valor dela").parentElement).toHaveTextContent("R$ 33,91");
    expect(screen.getByText("Depois dela").parentElement).toHaveTextContent("R$ 39,90");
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

describe("planStatusLine (linha de Ajustes)", () => {
  it("resume cada estado", () => {
    expect(planStatusLine({ ...base, state: "courtesy" })).toBe("Cortesia");
    expect(planStatusLine(base)).toBe("Sem plano");
    expect(planStatusLine(active)).toBe("Individual · Ativo");
    expect(planStatusLine({ ...active, state: "past_due" })).toBe("Individual · Cobrança recusada");
    expect(planStatusLine({ ...base, state: "pending" })).toBe("Cadastro não concluído");
    expect(planStatusLine({ ...active, state: "canceled" })).toBe("Individual · Cancelado");
    expect(planStatusLine({ ...base, state: "trial", trialEndsAt: LAUNCH_TRIAL_END.toISOString() })).toBe(
      "Teste grátis até 07/01",
    );
  });
});

describe("Teste grátis (prancha v2)", () => {
  const trial: PlanView = { ...base, state: "trial", trialEndsAt: LAUNCH_TRIAL_END.toISOString() };
  afterEach(() => vi.useRealTimers());

  it("cartão em teste: dias que faltam, data, Cadastrar pagamento e quando cobra", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-29T12:00:00.000Z") });
    render(<PlanCard view={trial} checkoutOpen chargeOn="08/01/2027" />);
    expect(screen.getByText("Teste grátis")).toBeInTheDocument();
    expect(screen.getByText("Faltam")).toBeInTheDocument();
    expect(screen.getByText("9")).toBeInTheDocument();
    expect(screen.getByText("Grátis até")).toBeInTheDocument();
    expect(screen.getByText("07/01/2027")).toBeInTheDocument();
    expect(screen.getByText("Já pode cadastrar o cartão: a primeira cobrança é só em 08/01/2027.")).toBeInTheDocument();
    expect(screen.queryByText(/quando você assinar/)).toBeNull();
    expect(screen.getByRole("link", { name: "Cadastrar pagamento" })).toHaveAttribute("href", "/assinar");
  });

  it("só consulta vinda do teste: Seu teste grátis acabou e Assinar, sem Reativar", () => {
    render(
      <PlanCard
        view={{ ...base, state: "read_only", readOnlyReason: "trial", readOnlyUntil: "2027-04-14T03:00:00.000Z" }}
        checkoutOpen
      />,
    );
    expect(screen.getByText(/Seu teste grátis acabou/)).toHaveTextContent("14/04");
    expect(screen.getByRole("link", { name: "Assinar" })).toHaveAttribute("href", "/assinar");
    expect(screen.getByText("Ao assinar, a cobrança é feita hoje.")).toBeInTheDocument();
    expect(screen.queryByText(/Reativar/)).toBeNull();
  });

  it("faixa: dias que faltam e, no último dia, hoje", () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-04T12:00:00.000Z") });
    const { unmount } = render(<TrialBanner trialEndsAt={LAUNCH_TRIAL_END} lastDay={false} />);
    expect(screen.getByRole("status")).toHaveTextContent("Seu teste grátis acaba em 3 dias.");
    expect(screen.getByRole("link", { name: "Assinar" })).toHaveAttribute("href", "/assinar");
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
    render(<PlanCard view={readOnly} checkoutOpen chargeOn="10/04/2027" />);
    expect(screen.getByText(/Sua conta está só para consulta até/)).toHaveTextContent("07/04");
    expect(screen.getByText(/Reative até lá e nada se perde/)).toBeInTheDocument();
    expect(screen.getByText("Ver agenda e clientes")).toBeInTheDocument();
    expect(screen.getByText("Liberado")).toBeInTheDocument();
    expect(screen.getByText("Novos agendamentos e link de reservas")).toBeInTheDocument();
    expect(screen.getByText("Pausado")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Exportar meus dados/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Apagar meus dados agora/ })).toHaveTextContent("Não dá para desfazer");
    expect(screen.getByRole("link", { name: "Reativar" })).toHaveAttribute("href", "/assinar?plano=individual&ia=0&periodo=m");
    expect(screen.getByText("Se assinar agora, a cobrança só começa em 10/04/2027.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver minha agenda" })).toHaveAttribute("href", "/agenda");
    expect(planStatusLine(readOnly)).toBe("Só consulta até 07/04");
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
