import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { PackageSalePlan } from "@/features/wallet/package-sale";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
const clientInfo = vi.hoisted(() => vi.fn());
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: () => Promise.resolve({ ok: true, data: { templates: [], validDays: 90 } }),
  loadClientPackages: clientInfo,
  loadRunningPromotions: () => Promise.resolve({ ok: true, data: [] }),
}));
const extras = vi.hoisted(() => vi.fn());
vi.mock("@/features/appointments/actions", () => ({
  bookingExtras: extras,
  bookingConflict: () => Promise.resolve({ ok: true, data: null }),
  bookingSlots: () => Promise.resolve({ ok: true, data: { slots: [] } }),
}));
vi.mock("@/features/clients/birthday-actions", () => ({
  loadBirthdayGift: () => Promise.resolve({ ok: true, data: null }),
}));
vi.mock("@/features/payments/actions", () => ({ payoutAction: () => Promise.resolve({ kind: "pix" }) }));

import { BookingSteps, type BookingStepsProps } from "@/features/appointments/BookingSteps";
import { bookingMoney, bookingNotice } from "@/features/appointments/booking-notice";

Element.prototype.scrollTo ??= () => {};
window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as never;

/** Relógio da trava de 500 ms na mão do teste. */
let agora = 1000;
const passa = (ms: number) => {
  agora += ms;
};

const message = (over = {}) => ({
  ok: true,
  data: { recentClientIds: [], linkEnabled: false, message: { connected: true, sends: true, packageLine: true, ...over } },
});

const info = (over = {}) => ({
  ok: true,
  data: { packages: [], boughtTemplateIds: [], pendingServiceIds: [], creditCents: 0, optedOut: false, ...over },
});

beforeEach(() => {
  clientInfo.mockReset().mockResolvedValue(info());
  agora = 1000;
  vi.spyOn(performance, "now").mockImplementation(() => agora);
  extras.mockReset().mockResolvedValue(message());
});

/** Espera as leituras chegarem: antes disso o botão final fica desligado. */
const pronto = () => act(async () => {});

const onSubmit = vi.fn<(fd: FormData) => void>();

function open(over: Partial<BookingStepsProps> = {}) {
  onSubmit.mockReset();
  return render(
    <BookingSteps
      formDomId="f"
      clients={[{ id: "c1", label: "Ana Souza", hint: "(11) 99999-0000" }]}
      services={[
        { id: "escova", label: "Escova", priceCents: 8000, durationMin: 60 },
        { id: "unha", label: "Unha", priceCents: 5000, durationMin: 60 },
      ]}
      date="2099-12-11"
      time="10:00"
      clientId="c1"
      serviceIds={["escova"]}
      depositPct={30}
      working={false}
      fieldErr={null}
      onSubmit={onSubmit}
      {...over}
    />,
  );
}

const bloco = () => screen.getByRole("group", { name: "Mensagem no WhatsApp", hidden: true });
const confirmar = () => screen.getByRole("button", { name: "Confirmar agendamento" });
const toca = () => fireEvent.click(confirmar());

describe("último passo do agendar", () => {
  it("botão 'Confirmar agendamento'; nos outros passos, 'Continuar'", async () => {
    open({ serviceIds: undefined, time: undefined });
    expect(screen.getByRole("button", { name: "Continuar" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Confirmar agendamento" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Escova/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(screen.getByRole("heading", { name: "Quando?" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Continuar" })).toBeInTheDocument();
  });

  it("com prévia: bloco 'Ana recebe agora no WhatsApp' e 'Ver mensagem'", async () => {
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Ana recebe agora no WhatsApp"));
    expect(bloco()).toHaveTextContent("A confirmação do horário.");
    expect(screen.queryByRole("button", { name: /Ver o que/ })).toBeNull();
    fireEvent.click(within(bloco()).getByRole("button", { name: "Ver mensagem" }));
    expect(await screen.findByRole("dialog", { name: "O que Ana recebe" })).toBeInTheDocument();
  });

  it("sinal com link agendado: o bloco diz o dia e a hora do link", async () => {
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Ana recebe agora"));
    fireEvent.click(screen.getByRole("button", { name: /^Sinal/, hidden: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Pronto" }));
    await waitFor(() => expect(bloco()).toHaveTextContent(/com o pedido do sinal de R\$\s24,00\./));
    fireEvent.click(screen.getByRole("button", { name: /^Sinal/, hidden: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Escolher dia" }));
    fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    await waitFor(() =>
      expect(bloco()).toHaveTextContent(/O link do sinal de R\$\s24,00 sai [a-zá]{3}, \d{1,2}\/\d{1,2} às \d{1,2}:\d{2}\./),
    );
    expect(bloco()).not.toHaveTextContent("com o pedido do sinal");
  });

  it("evento de fora: 'Avisar Ana agora' desmarcada no bloco, sem segunda pergunta; notifyClient='0'", async () => {
    open({ fromBlockId: "b1" });
    const caixa = await screen.findByRole("checkbox", { name: "Avisar Ana agora" });
    expect(caixa).not.toBeChecked();
    expect(bloco()).toContainElement(caixa);
    expect(bloco()).toHaveTextContent("Nenhuma mensagem é enviada agora.");
    expect(bloco()).toHaveTextContent("O 1º aviso, que pede a confirmação, sai sozinho no horário de sempre.");
    passa(500);
    toca();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit.mock.calls[0]![0].get("notifyClient")).toBe("0");
  });

  it("evento de fora com a caixa marcada: avisa e manda notifyClient='1'", async () => {
    open({ fromBlockId: "b1" });
    fireEvent.click(await screen.findByRole("checkbox", { name: "Avisar Ana agora" }));
    expect(bloco()).toHaveTextContent("Ana recebe agora no WhatsApp");
    passa(500);
    toca();
    expect(onSubmit.mock.calls[0]![0].get("notifyClient")).toBe("1");
  });

  it("fora de evento de fora, o formulário não leva notifyClient", async () => {
    open();
    await pronto();
    passa(500);
    toca();
    expect(onSubmit.mock.calls[0]![0].has("notifyClient")).toBe(false);
  });

  it("mensagem desligada em Ajustes: 'Nenhuma mensagem é enviada agora.'", async () => {
    extras.mockResolvedValue(message({ sends: false }));
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Nenhuma mensagem é enviada agora."));
    expect(within(bloco()).queryByRole("button", { name: "Ver mensagem" })).toBeNull();
  });

  it("sem internet ao conferir a mensagem: erro com 'Tentar de novo', sem ficar carregando", async () => {
    extras.mockRejectedValueOnce(new Error("rede"));
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Não deu para conferir o que sai no WhatsApp."));
    fireEvent.click(within(bloco()).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(bloco()).toHaveTextContent("Ana recebe agora no WhatsApp"));
  });

  it("pausa: linha de aviso, sem PauseConfirm; um toque agenda", async () => {
    const dia = { opens: "09:00", closes: "18:00", breakStart: "12:00", breakEnd: "13:00" };
    open({ time: "12:00", week: Array.from({ length: 7 }, () => dia) });
    await pronto();
    expect(screen.getByText(/pega sua pausa \(12:00 às 13:00\)/)).toBeInTheDocument();
    passa(500);
    toca();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("toque em até 500 ms depois de chegar no último passo não agenda", async () => {
    open({ time: undefined });
    await pronto();
    fireEvent.click(screen.getByRole("button", { name: /Outro horário/ }));
    passa(5000);
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    // o segundo toque do duplo toque cai no botão que nasceu no mesmo lugar
    passa(499);
    toca();
    act(() => void fireEvent.submit(document.getElementById("f")!)); // Enter
    expect(onSubmit).not.toHaveBeenCalled();
    expect(confirmar()).toBeEnabled();
    passa(1);
    toca();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });
});

/** Abre a folha do Sinal e aceita o sugerido (30% = R$ 24,00). `depois`: link agendado. */
async function pedeSinal(depois = false) {
  await waitFor(() => expect(bloco()).not.toHaveTextContent("Conferindo"));
  fireEvent.click(screen.getByRole("button", { name: /^Sinal/, hidden: true }));
  if (depois) fireEvent.click(await screen.findByRole("button", { name: "Escolher dia" }));
  fireEvent.click(await screen.findByRole("button", { name: "Pronto" }));
}
const previa = async () => {
  fireEvent.click(within(bloco()).getByRole("button", { name: "Ver mensagem", hidden: true }));
  return screen.findByRole("dialog", { name: "O que Ana recebe" });
};

describe("cliente que pediu SAIR", () => {
  it("diz que nada é enviado, sem prévia, caixa nem linhas de depois", async () => {
    clientInfo.mockResolvedValue(info({ optedOut: true }));
    open({ fromBlockId: "b1" });
    await waitFor(() => expect(bloco()).toHaveTextContent("Ana pediu para não receber mensagens. Nada é enviado."));
    expect(bloco()).not.toHaveTextContent("recebe agora");
    expect(screen.queryByRole("checkbox", { name: "Avisar Ana agora" })).toBeNull();
    expect(within(bloco()).queryByRole("button", { name: "Ver mensagem" })).toBeNull();
    const sinal = screen.getByRole("button", { name: /^Sinal/, hidden: true });
    fireEvent.click(sinal);
    const folha = await screen.findByRole("dialog", { name: "Sinal" });
    expect(folha).toHaveTextContent("combine o pagamento por onde vocês conversam");
    expect(folha).toHaveTextContent("a receber");
    expect(folha).not.toHaveTextContent(/Vai (um link )?(de pagamento )?no WhatsApp/);
    expect(within(folha).queryByRole("button", { name: "Escolher dia" })).toBeNull();
    fireEvent.click(within(folha).getByRole("button", { name: "Pronto" }));
    expect(bloco()).not.toHaveTextContent("O link do");
    expect(sinal).not.toHaveTextContent("link");
    passa(500);
    fireEvent.submit(document.getElementById("f")!);
    expect(onSubmit.mock.calls[0]![0].get("notifyClient")).toBe("0");
  });
});

describe("crédito do cliente", () => {
  it("cobre parte: o aviso e a prévia pedem só o que sobra", async () => {
    clientInfo.mockResolvedValue(info({ creditCents: 1000 }));
    open();
    await pedeSinal();
    await waitFor(() => expect(bloco()).toHaveTextContent(/com o pedido do sinal de R\$\s14,00\./));
    const d = await previa();
    expect(d).toHaveTextContent(/14,00/);
    expect(d).not.toHaveTextContent(/24,00/);
  });

  it("cobre tudo: sem pedido; a prévia mostra o recibo que o servidor manda", async () => {
    clientInfo.mockResolvedValue(info({ creditCents: 5000 }));
    open();
    await pedeSinal(true);
    await waitFor(() => expect(bloco()).toHaveTextContent("A confirmação do horário."));
    expect(bloco()).not.toHaveTextContent("sinal");
    expect(screen.getByRole("button", { name: /^Sinal/, hidden: true })).not.toHaveTextContent("link");
    expect(await previa()).toHaveTextContent(/Sinal de R\$\s50,00 recebido/);
  });

  it("cobre tudo com a mensagem desligada: nada é enviado", async () => {
    extras.mockResolvedValue(message({ sends: false }));
    clientInfo.mockResolvedValue(info({ creditCents: 5000 }));
    open();
    await pedeSinal();
    await waitFor(() => expect(bloco()).toHaveTextContent("Nenhuma mensagem é enviada agora."));
    expect(bloco()).not.toHaveTextContent("sinal");
  });

  it("cobre tudo em evento de fora: a caixa volta, desmarcada, e vale no notifyClient", async () => {
    clientInfo.mockResolvedValue(info({ creditCents: 5000 }));
    open({ fromBlockId: "b1" });
    await pedeSinal();
    const caixa = await screen.findByRole("checkbox", { name: "Avisar Ana agora", hidden: true });
    expect(caixa).not.toBeChecked();
    expect(bloco()).toHaveTextContent("Nenhuma mensagem é enviada agora.");
    passa(500);
    fireEvent.submit(document.getElementById("f")!);
    expect(onSubmit.mock.calls[0]![0].get("notifyClient")).toBe("0");
    fireEvent.click(caixa);
    fireEvent.submit(document.getElementById("f")!);
    expect(onSubmit.mock.calls[1]![0].get("notifyClient")).toBe("1");
  });
});

describe("enquanto confere", () => {
  it("botão desligado; a trava conta de quando ele liga", async () => {
    let chega!: (v: unknown) => void;
    clientInfo.mockReturnValue(new Promise((r) => (chega = r)));
    open();
    await waitFor(() => expect(extras).toHaveBeenCalled());
    expect(bloco()).toHaveTextContent("Conferindo o que sai no WhatsApp…");
    expect(bloco()).not.toHaveTextContent("R$");
    expect(confirmar()).toBeDisabled();
    passa(5000);
    await act(async () => chega(info()));
    expect(confirmar()).toBeEnabled();
    toca();
    expect(onSubmit).not.toHaveBeenCalled();
    passa(500);
    toca();
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("leitura do cliente falhou: avisa, deixa agendar e tenta de novo", async () => {
    clientInfo.mockResolvedValueOnce({ ok: false, code: "UNKNOWN" });
    open();
    await waitFor(() => expect(bloco()).toHaveTextContent("Não deu para conferir o que sai no WhatsApp."));
    expect(bloco()).not.toHaveTextContent("recebe agora");
    expect(confirmar()).toBeEnabled();
    fireEvent.click(within(bloco()).getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(bloco()).toHaveTextContent("Ana recebe agora no WhatsApp"));
  });
});

describe("leitura falhou em evento de fora", () => {
  it("sem pedido de sinal, diz que o aviso não vai sair", async () => {
    clientInfo.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    open({ fromBlockId: "b1" });
    await waitFor(() => expect(bloco()).toHaveTextContent("Sem pedido de sinal, o aviso não será enviado."));
    fireEvent.click(screen.getByRole("button", { name: /^Sinal/, hidden: true }));
    fireEvent.click(await screen.findByRole("button", { name: "Pronto" }));
    await waitFor(() => expect(bloco()).not.toHaveTextContent("o aviso não será enviado"));
  });
});

describe("dinheiro que o servidor conta como pago (useCredit + sessão do pacote)", () => {
  const base = { request: 3000, paidNow: 0, totalCents: 8000, owedCents: 8000, creditCents: 0 };

  it("crédito abate o pedido; usa até o total, não só até o sinal", () => {
    expect(bookingMoney({ ...base, creditCents: 1000 })).toEqual({ deposit: { cents: 2000, full: false }, paid: null });
    expect(bookingMoney({ ...base, creditCents: 9000 })).toEqual({ deposit: null, paid: { cents: 8000, full: true } });
  });

  it("a sessão do pacote também conta como paga", () => {
    const n = bookingMoney({ ...base, request: 1500, totalCents: 9000, owedCents: 5000 });
    expect(n).toEqual({ deposit: null, paid: { cents: 4000, full: false } });
  });

  it("crédito não entra quando já pagou tudo, nem com saldo negativo", () => {
    expect(bookingMoney({ ...base, request: null, paidNow: 8000, creditCents: 500 }).paid).toEqual({
      cents: 8000,
      full: true,
    });
    expect(bookingMoney({ ...base, creditCents: -500 }).deposit).toEqual({ cents: 3000, full: false });
  });
});

describe("o que sai no WhatsApp (mesmas regras do servidor)", () => {
  const base = {
    connected: true,
    sends: true,
    future: true,
    fromBlock: false,
    tellNow: false,
    optedOut: false,
    deposit: null,
    linkAt: null,
    plan: null,
  };
  const sinal = { cents: 3000, full: false };
  const plano: PackageSalePlan = {
    templateId: "t",
    mode: "full",
    via: "link",
    method: null,
    priceCents: 15000,
    depositCents: null,
    linkDate: null,
    linkTime: null,
    restDate: null,
    restTime: null,
  };

  it("mensagem desligada, mas com sinal pedido: o pedido sai", () => {
    const n = bookingNotice({ ...base, sends: false, deposit: sinal });
    expect(n.confirmation).toBe(true);
    expect(n.now).toMatch(/pedido do sinal de R\$\s30,00/);
  });

  it("horário que já passou ou WhatsApp desconectado: nada", () => {
    expect(bookingNotice({ ...base, future: false, deposit: sinal }).now).toBeNull();
    expect(bookingNotice({ ...base, connected: false, sends: false, deposit: sinal }).now).toBeNull();
  });

  it("pedido do total fala em pagamento", () => {
    expect(bookingNotice({ ...base, deposit: { cents: 8000, full: true } }).now).toContain("pedido do pagamento");
  });

  it("link do pacote sai mesmo com a mensagem desligada e sem marcar o aviso", () => {
    const n = bookingNotice({ ...base, fromBlock: true, plan: plano });
    expect(n.confirmation).toBe(false);
    expect(n.now).toMatch(/^O link do pacote, de R\$\s150,00\./);
  });

  it("WhatsApp desconectado ou cliente que saiu: nem as linhas de depois", () => {
    const later = { ...plano, mode: "later" as const, linkDate: "2099-12-09", linkTime: "09:00" };
    expect(bookingNotice({ ...base, connected: false, sends: false, plan: later }).later).toEqual([]);
    expect(bookingNotice({ ...base, optedOut: true, plan: later })).toEqual({ confirmation: false, now: null, later: [] });
  });

  it("pacote com link agendado e restante agendado: dizem quando", () => {
    const later = bookingNotice({ ...base, plan: { ...plano, mode: "later", linkDate: "2099-12-09", linkTime: "09:00" } });
    expect(later.later.join(" ")).toMatch(/O link do pacote, de R\$\s150,00, sai qua, 9\/12 às 0?9:00\./);
    const split = bookingNotice({
      ...base,
      plan: { ...plano, mode: "split", depositCents: 5000, restDate: "2099-12-09", restTime: "14:00" },
    });
    expect(split.now).toMatch(/O link do pacote, de R\$\s50,00/);
    expect(split.later.join(" ")).toMatch(/O link do restante do pacote, de R\$\s100,00, sai qua, 9\/12 às 14:00\./);
  });
});
