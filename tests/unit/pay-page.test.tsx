import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PlanView } from "@/features/billing/view";

const refresh = vi.fn();
// O roteador do Next é estável entre renderizações; um objeto novo a cada uma reiniciaria os efeitos
const router = { refresh, replace: vi.fn() };
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/features/billing/actions", () => ({
  startSubscriptionAction: vi.fn(),
  switchToYearlyAction: vi.fn(),
  changePlanAction: vi.fn(),
  syncMySubscriptionAction: vi.fn(),
}));
const problem = vi.fn();
const warning = vi.fn();
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: (...a: unknown[]) => problem(...a), success: vi.fn(), problem: (...a: unknown[]) => warning(...a) },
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
  offer: null,
  discountFullCents: null,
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
  trialEndsAt: "2027-01-08T02:59:59.999Z",
  paidUntil: null,
  paidApproved: false,
  serverNow: "2026-12-26T12:00:00Z",
  ...o,
});
const show = (o: Partial<Props> = {}) => render(<PayPage {...props(o)} />);
const text = () => document.body.textContent ?? "";
const APP_UA = "Mozilla/5.0 (Linux; Android 15) BubblyApp/1.0";

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: new Date("2026-12-26T12:00:00Z") });
  // A folha de ajuste escolhe o lado pela largura
  window.matchMedia = vi.fn().mockReturnValue({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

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
      shownDay: "08/01/2027",
    });
    expect(problem).toHaveBeenCalled();
  });

  it("escolher sem teste: cobra hoje", () => {
    show({ view: view({ state: "none", trialEndsAt: null }), trialEndsAt: null });
    expect(text()).toContain("Primeira cobrança hoje");
    expect(text()).not.toContain("Hoje você não paga nada.");
    expect(screen.getByRole("button", { name: "Pagar com cartão" })).toBeEnabled();
  });

  it("começa no período que veio do site", () => {
    show({ choice: { planId: "individual", interval: "year", autoAgenda: false } });
    expect(screen.getByRole("radio", { name: /Anual/ })).toHaveAttribute("aria-checked", "true");
  });

  const noSale = () => {
    expect(screen.getByRole("link", { name: "Voltar para a agenda" })).toHaveAttribute("href", "/agenda");
    expect(screen.getAllByRole("link")).toHaveLength(1);
    expect(screen.queryByRole("button")).toBeNull();
    expect(text()).not.toContain("R$");
    expect(screen.getByText("Esta página não abre no aplicativo")).toBeInTheDocument();
  };

  it("no aplicativo da loja: sem preço, link de pagamento nem botão", () => {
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
    expect(screen.getByRole("status")).toHaveTextContent("Confirmando…");
    // Desistiu no Mercado Pago e voltou pelo link de lá: não fica preso na espera
    expect(screen.getByRole("link", { name: "Não terminou o cadastro? Continuar" })).toHaveAttribute("href", "/assinar");
    rerender(<PayPage {...props({ returned: true, view: active() })} />);
    expect(screen.getByRole("heading", { name: "Tudo certo" })).toBeInTheDocument();
    expect(text()).toContain("A primeira cobrança é em 08/01/2027.");
    expect(screen.getByRole("link", { name: "Ir para o Bubbly" })).toHaveAttribute("href", "/agenda");
  });

  const stepStates = () => screen.getAllByRole("listitem").map((li) => `${li.textContent}:${li.dataset.s}`);
  const wait = (ms: number) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
  const returnedPending = { returned: true, view: view({ state: "pending" }) };

  it("volta do pagamento: só a primeira etapa fica verde enquanto consulta", async () => {
    vi.mocked(actions.syncMySubscriptionAction).mockResolvedValue({ ok: true, data: view({ state: "pending" }) });
    show(returnedPending);
    expect(screen.getByRole("heading", { level: 1, name: "Confirmando…" })).toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(1);
    await wait(8000);
    expect(stepStates()).toEqual([
      "Voltando do Mercado Pago:done",
      "Conferindo o cadastro do cartão:run",
      "Liberando seu plano:wait",
    ]);
  });

  it.each([
    ["ativou: completa as etapas", active(), ["done", "done", "done"]],
    ["cancelada no Mercado Pago: nada de sucesso", view({ state: "canceled" }), ["done", "run", "wait"]],
  ])("volta do pagamento, %s", async (_, data, states) => {
    vi.mocked(actions.syncMySubscriptionAction).mockResolvedValue({ ok: true, data });
    show(returnedPending);
    await wait(4000);
    expect(screen.getAllByRole("listitem").map((li) => li.dataset.s)).toEqual(states);
    // Ativada: as etapas completas ficam à vista um instante antes de trocar a tela
    if (data.state === "active") expect(refresh).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  });

  it("consulta travada não segura o prazo, e a resposta atrasada ainda vale", async () => {
    let answer!: (r: Awaited<ReturnType<typeof actions.syncMySubscriptionAction>>) => void;
    vi.mocked(actions.syncMySubscriptionAction).mockReturnValue(new Promise((ok) => (answer = ok)));
    show(returnedPending);
    await wait(64_000);
    expect(screen.getByRole("status")).toHaveTextContent("Ainda não confirmou");
    await act(async () => answer({ ok: true, data: active() }));
    expect(screen.getAllByRole("listitem").map((li) => li.dataset.s)).toEqual(["done", "done", "done"]);
    await vi.waitFor(() => expect(refresh).toHaveBeenCalledOnce());
  });

  it("volta do pagamento sem confirmar em 60 s: diz com calma e mantém o Continuar", async () => {
    vi.mocked(actions.syncMySubscriptionAction).mockResolvedValue({ ok: true, data: view({ state: "pending" }) });
    show(returnedPending);
    await wait(64_000);
    expect(screen.getByRole("status")).toHaveTextContent("Ainda não confirmouPode fechar: o plano é liberado assim que o Mercado Pago confirmar.");
    expect(screen.getAllByRole("listitem").map((li) => li.dataset.s)).toEqual(["done", "wait", "wait"]);
    expect(screen.getByRole("link", { name: "Não terminou o cadastro? Continuar" })).toBeInTheDocument();
  });

  it("o campo do e-mail explica qual usar", () => {
    show();
    expect(screen.getByRole("textbox", { name: "E-mail da sua conta Mercado Pago" })).toHaveAccessibleDescription(
      "Use o mesmo e-mail com que você entra no Mercado Pago. Se for diferente, ele pode recusar o cartão.",
    );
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

  const AFTER_TRIAL = new Date("2027-01-08T12:00:00Z");

  it("o teste acaba com a tela aberta: o texto muda sozinho", () => {
    show();
    expect(text()).toContain("Hoje você não paga nada.");
    act(() => {
      vi.setSystemTime(AFTER_TRIAL);
      vi.advanceTimersByTime(30_000);
    });
    expect(text()).not.toContain("Hoje você não paga nada.");
    expect(screen.getByRole("button", { name: "Pagar com cartão" })).toBeInTheDocument();
  });

  it("o teste acaba antes do toque: atualiza a tela e não envia nesse toque", async () => {
    vi.mocked(actions.startSubscriptionAction).mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE" });
    show();
    vi.setSystemTime(AFTER_TRIAL);
    fireEvent.click(screen.getByRole("button", { name: "Cadastrar cartão" }));
    expect(actions.startSubscriptionAction).not.toHaveBeenCalled();
    expect(text()).toContain("Primeira cobrança hoje");
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Pagar com cartão" })));
    expect(actions.startSubscriptionAction).toHaveBeenCalledOnce();
  });

  const canceledProps = { view: view({ state: "canceled", trialEndsAt: null }), trialEndsAt: null, paidUntil: "2027-02-10T12:00:00Z" };

  it("cancelada sem pagamento aprovado: pode usar até, sem dizer que pagou", () => {
    show(canceledProps);
    expect(text()).toContain("Você pode usar até 10/02/2027.");
    expect(text()).not.toContain("pago até");
  });

  it("cancelada com período pago: diz até quando e só cobra depois", () => {
    show({ ...canceledProps, paidApproved: true });
    expect(text()).toContain("Seu plano atual está pago até 10/02/2027.");
    expect(text()).toContain("Primeira cobrança em 10/02/2027");
    expect(text()).not.toContain("período grátis");
    expect(screen.getByRole("button", { name: "Cadastrar cartão" })).toBeInTheDocument();
  });

  it("aparelho com o relógio atrasado: vale a hora do servidor", () => {
    vi.setSystemTime(new Date("2026-12-01T12:00:00Z"));
    show({ serverNow: AFTER_TRIAL.toISOString() });
    expect(text()).toContain("Primeira cobrança hoje");
    act(() => {
      vi.advanceTimersByTime(30_000);
    });
    expect(text()).toContain("Primeira cobrança hoje");
  });

  it("o servidor vê outra data: avisa, atualiza a tela e não sai dela", async () => {
    vi.mocked(actions.startSubscriptionAction).mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE", field: "shownDay" });
    show();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cadastrar cartão" })));
    expect(refresh).toHaveBeenCalled();
    expect(warning).toHaveBeenCalledWith("A data da cobrança mudou", "Confira e toque de novo.");
    expect(problem).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Cadastrar cartão" })).toBeEnabled();
  });

  const restore = (persisted: boolean) =>
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
    });

  it.each([
    ["cadastro", {}, "Cadastrar cartão", "startSubscriptionAction"],
    ["anual", { view: active() }, "Mudar para anual", "switchToYearlyAction"],
  ] as const)("%s: voltar do Mercado Pago pelo navegador destrava o botão", async (_, over, label, action) => {
    vi.mocked(actions[action]).mockReturnValue(new Promise(() => {}));
    show(over);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: label })));
    expect(screen.getByRole("button", { name: /Abrindo o Mercado Pago/ })).toBeDisabled();
    restore(false);
    expect(screen.queryByRole("button", { name: label })).toBeNull();
    restore(true);
    expect(screen.getByRole("button", { name: label })).toBeEnabled();
  });

  it("volta da troca para anual sem confirmar: não diz que deu certo", () => {
    show({ yearlyReturn: true, view: active() });
    expect(screen.queryByRole("heading", { name: "Tudo certo" })).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("A troca para o anual ainda não foi confirmada.");
  });

  it("volta da troca para anual já confirmada", () => {
    show({ yearlyReturn: true, view: active({ interval: "year", amountCents: 39900, trialEndsAt: null }) });
    expect(screen.getByRole("heading", { name: "Tudo certo" })).toBeInTheDocument();
    expect(text()).toContain("Seu plano agora é anual.");
  });

  it("entrou mas não está em nenhum estabelecimento", () => {
    show({ logged: false, owner: false, noStudio: true, view: null });
    expect(screen.queryByRole("link", { name: "Criar conta ou entrar" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Entrar" })).toBeNull();
    expect(screen.getByRole("link", { name: "Continuar" })).toHaveAttribute("href", "/sem-acesso");
  });

  it("cobrança recusada: leva ao Mercado Pago", () => {
    show({ view: active({ state: "past_due" }) });
    expect(screen.getByRole("link", { name: /Trocar cartão no Mercado Pago/ })).toBeInTheDocument();
  });
});

describe("PayPage na conta Empresa", () => {
  const emp = () => view({ accountPlan: "empresa" });
  const choice = { planId: "empresa_4_6", interval: "month", autoAgenda: false } as const;

  it("mostra as faixas do Empresa e o Individual, com a faixa sugerida marcada", () => {
    show({ view: emp(), choice });
    expect(screen.getByRole("radio", { name: /Empresa 4 a 6/ })).toBeChecked();
    expect(screen.getByRole("radio", { name: /Individual/ })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: /Empresa 7 a 10/ })).toBeInTheDocument();
    expect(text()).toMatch(/R\$\s219,90/);
  });

  const NO_WAY_BACK = "Sua conta passa a ser Individual. Por enquanto, não dá para voltar ao Empresa depois.";

  it("escolher o Individual avisa antes do botão que não dá para voltar ao Empresa", () => {
    show({ view: emp(), choice });
    expect(text()).not.toContain(NO_WAY_BACK);
    fireEvent.click(screen.getByRole("radio", { name: /Individual/ }));
    const warning = screen.getByText(NO_WAY_BACK);
    const button = screen.getByRole("button", { name: "Cadastrar cartão" });
    expect(warning.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("conta Individual não recebe o aviso", () => {
    show();
    expect(text()).not.toContain(NO_WAY_BACK);
  });

  it("ajustar plano: escolher o Individual avisa antes de salvar", () => {
    show({ view: active({ accountPlan: "empresa", planId: "empresa_2_3", amountCents: 12990 }) });
    fireEvent.click(screen.getByRole("button", { name: "Ajustar plano" }));
    expect(text()).not.toContain(NO_WAY_BACK);
    fireEvent.click(screen.getByRole("radio", { name: /Individual/ }));
    expect(screen.getByText(NO_WAY_BACK)).toBeInTheDocument();
  });

  it("conta Individual não vê faixa Empresa", () => {
    show();
    expect(screen.queryByRole("radio", { name: /Empresa/ })).toBeNull();
  });

  it("Individual com equipe maior que 1: tela que explica, com o caminho para a equipe", async () => {
    vi.mocked(actions.startSubscriptionAction).mockResolvedValueOnce({
      ok: false,
      code: "BILLING_SEATS_EXCEED",
      field: "4",
    });
    show({ view: emp(), choice: { ...choice, planId: "individual" } });
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Cadastrar cartão" })));
    expect(screen.getByRole("heading", { name: "Sua equipe não cabe nesse plano" })).toBeInTheDocument();
    expect(text()).toContain("Sua equipe tem 4 pessoas");
    expect(text()).toContain("Nada foi cobrado e ninguém foi desativado.");
    expect(screen.getByRole("link", { name: "Ver minha equipe" })).toHaveAttribute("href", "/equipe");
    expect(problem).not.toHaveBeenCalled();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Escolher outro plano" })));
    expect(screen.getByRole("button", { name: "Cadastrar cartão" })).toBeEnabled();
  });
});
