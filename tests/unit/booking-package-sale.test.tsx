import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
const template = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Escova 4x",
  status: "running",
  serviceIds: ["escova"],
  pricedCents: 15000,
  sessionsTotal: 3,
  saveCents: 9000,
  fullCents: 24000,
  offPct: 37,
  left: null,
  maxClients: null,
  promo: "",
  preview: "",
  services: [],
};
const client = vi.hoisted(() => ({ optedOut: false }));
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: () => Promise.resolve({ ok: true, data: { templates: [template], validDays: 90 } }),
  loadClientPackages: () =>
    Promise.resolve({ ok: true, data: { packages: [], boughtTemplateIds: [], pendingServiceIds: [], creditCents: 0, optedOut: client.optedOut } }),
  loadRunningPromotions: () => Promise.resolve({ ok: true, data: [] }),
  sellPackageAction: vi.fn(),
  packageLinkShortcutsAction: vi.fn(),
  resendPackageLinkAction: vi.fn(),
  createPackageTemplateAction: vi.fn(),
  updatePackageTemplateAction: vi.fn(),
}));
vi.mock("@/features/appointments/actions", () => ({
  bookingExtras: () =>
    Promise.resolve({
      ok: true,
      data: { recentClientIds: [], linkEnabled: true, message: { sends: true, packageLine: true } },
    }),
  bookingConflict: () => Promise.resolve({ ok: true, data: null }),
  bookingSlots: () => Promise.resolve({ ok: true, data: { slots: [] } }),
}));
vi.mock("@/features/clients/birthday-actions", () => ({
  loadBirthdayGift: () => Promise.resolve({ ok: true, data: null }),
}));
const payoutNow = vi.hoisted(() => ({ value: { kind: "mercadopago" } as unknown, pending: false }));
vi.mock("@/features/payments/actions", () => ({
  payoutAction: () =>
    payoutNow.pending
      ? new Promise(() => {})
      : payoutNow.value instanceof Error
        ? Promise.reject(payoutNow.value)
        : Promise.resolve(payoutNow.value),
}));

import { BookingSteps } from "@/features/appointments/BookingSteps";

Element.prototype.scrollTo ??= () => {};

window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const services = [
  { id: "escova", label: "Escova", priceCents: 8000, durationMin: 60 },
  { id: "unha", label: "Unha", priceCents: 5000, durationMin: 60 },
];
const clients = [{ id: "c1", label: "Ana Souza", hint: "(11) 99999-0000", noPhone: false }];

function open(over: { time?: string } = {}) {
  render(
    <BookingSteps
      formDomId="f"
      clients={clients as never}
      services={services}
      date="2099-12-11"
      time={over.time}
      clientId="c1"
      depositPct={30}
      working={false}
      fieldErr={null}
      onSubmit={vi.fn()}
    />,
  );
}

let clock = 0;
beforeEach(() => {
  vi.clearAllMocks();
  client.optedOut = false;
  payoutNow.value = { kind: "mercadopago" };
  payoutNow.pending = false;
  // a busca do payout é guardada por 20 s: cada teste avança o relógio para começar do zero
  clock += 60_000;
  vi.spyOn(Date, "now").mockReturnValue(Date.UTC(2099, 11, 1) + clock);
});

describe("pacote à venda escolhido no agendar", () => {
  it("marca o serviço e o rodapé vira serviço + pacote com o preço do pacote", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Pacote à venda/ }));
    expect(screen.getByRole("button", { name: /^Escova/, pressed: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Levar o pacote/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText(/1 serviço \+ pacote/)).toBeInTheDocument();
    expect(screen.getByText("R$ 150,00")).toBeInTheDocument();
  });

  it("outros serviços somam ao preço do pacote", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Pacote à venda/ }));
    fireEvent.click(screen.getByRole("button", { name: /Unha/ }));
    expect(screen.getByText(/2 serviços \+ pacote/)).toBeInTheDocument();
    expect(screen.getByText("R$ 200,00")).toBeInTheDocument();
  });

  it("tocar de novo desmarca o pacote e volta ao preço do serviço", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Pacote à venda/ }));
    fireEvent.click(screen.getByRole("button", { name: /Levar o pacote/ }));
    expect(screen.getByRole("button", { name: /Pacote à venda/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByText(/1 serviço ·/)).toBeInTheDocument();
    expect(screen.getAllByText("R$ 80,00").length).toBeGreaterThan(0);
  });

  it("desmarcar o serviço tira o pacote", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: /Pacote à venda/ }));
    fireEvent.click(screen.getByRole("button", { name: /^Escova/ }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /Pacote à venda/ })).toHaveAttribute("aria-pressed", "false"),
    );
    expect(screen.getByText("Escolha pelo menos um")).toBeInTheDocument();
  });
});

describe("Conferir com o pacote à venda", () => {
  async function toReview(extraService?: RegExp) {
    open({ time: "09:00" });
    fireEvent.click(await screen.findByRole("button", { name: /Pacote à venda/ }));
    if (extraService) fireEvent.click(screen.getByRole("button", { name: extraService }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText("Pagamento do pacote");
  }
  const packageSale = () => JSON.parse((document.querySelector('input[name="packageSale"]') as HTMLInputElement).value);

  it("mostra o pacote, a sessão 1, o total e o pagamento padrão (tudo agora por link)", async () => {
    await toReview();
    expect(screen.getByText(/sessão 1 de 3/)).toBeInTheDocument();
    expect(screen.getByText(/Pacote Escova 4x · 3 sessões/)).toBeInTheDocument();
    expect(screen.getByText(/Tudo agora · link de R\$\s*150,00/)).toBeInTheDocument();
    expect(await screen.findByText("Recebe pelo Mercado Pago")).toBeInTheDocument();
    expect(packageSale()).toMatchObject({ templateId: template.id, mode: "full", via: "link", priceCents: 15000 });
    // o pacote cobre tudo: não pede sinal do horário
    expect(screen.queryByText("Sinal")).not.toBeInTheDocument();
  });

  it("outro serviço no mesmo agendamento mantém o Sinal normal", async () => {
    await toReview(/^Unha/);
    expect(screen.getByText("Sinal")).toBeInTheDocument();
  });

  it("escolher sinal + restante na folha atualiza a linha e o formulário", async () => {
    await toReview();
    fireEvent.click(screen.getByRole("button", { name: /Pagamento do pacote/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Sinal + restante" }));
    fireEvent.click(screen.getByRole("button", { name: "Pronto" }));
    await waitFor(() => expect(packageSale()).toMatchObject({ mode: "split", depositCents: 4500 }));
    expect(screen.getByText(/Sinal R\$\s*45,00 · resta R\$\s*105,00/)).toBeInTheDocument();
  });
});

describe("link só com Mercado Pago ativo", () => {
  async function toReview() {
    open({ time: "09:00" });
    fireEvent.click(await screen.findByRole("button", { name: /Pacote à venda/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    await screen.findByText("Pagamento do pacote");
  }
  const packageSale = () => JSON.parse((document.querySelector('input[name="packageSale"]') as HTMLInputElement).value);

  it("com chave Pix (mesmo com Mercado Pago no tenant) não oferece link e vira já recebido", async () => {
    payoutNow.value = { kind: "pix", key: "CPF final 1234" };
    await toReview();
    await waitFor(() => expect(packageSale()).toMatchObject({ via: "paid", method: "pix" }));
    fireEvent.click(screen.getByRole("button", { name: /Pagamento do pacote/ }));
    await screen.findByRole("button", { name: "Pronto" });
    expect(screen.queryByRole("button", { name: "Mandar link" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Agendar um dia" })).not.toBeInTheDocument();
  });

  it("cliente que pediu SAIR: sem link, e a folha diz o motivo", async () => {
    client.optedOut = true;
    await toReview();
    await waitFor(() => expect(packageSale()).toMatchObject({ via: "paid", method: "pix" }));
    fireEvent.click(screen.getByRole("button", { name: /Pagamento do pacote/ }));
    const folha = await screen.findByRole("dialog", { name: "Pagamento do pacote" });
    expect(folha).toHaveTextContent("Pediu para não receber mensagens. Nada vai no WhatsApp");
    expect(folha).not.toHaveTextContent("conecte o Mercado Pago");
    expect(screen.queryByRole("button", { name: "Mandar link" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Agendar um dia" })).not.toBeInTheDocument();
  });

  it("conta do Mercado Pago desconectada também não oferece link", async () => {
    payoutNow.value = { kind: "mercadopago_off" };
    await toReview();
    await waitFor(() => expect(packageSale()).toMatchObject({ via: "paid" }));
    fireEvent.click(screen.getByRole("button", { name: /Pagamento do pacote/ }));
    await screen.findByRole("button", { name: "Pronto" });
    expect(screen.queryByRole("button", { name: "Mandar link" })).not.toBeInTheDocument();
  });

  it("enquanto carrega: sem link e com placeholder no lugar do chip", async () => {
    payoutNow.pending = true;
    await toReview();
    expect(packageSale()).toMatchObject({ via: "paid" });
    expect(screen.getByRole("status", { name: "Conferindo por onde recebe" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Pagamento do pacote/ }));
    await screen.findByRole("button", { name: "Pronto" });
    expect(screen.queryByRole("button", { name: "Mandar link" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("status", { name: "Conferindo por onde recebe", hidden: true }).length).toBeGreaterThan(
      1,
    );
  });

  it("enquanto carrega: o Agendar fica desabilitado", async () => {
    payoutNow.pending = true;
    await toReview();
    expect(screen.getByRole("button", { name: "Confirmar agendamento" })).toBeDisabled();
  });

  it("quando a busca falha: Agendar desabilitado e Tentar de novo refaz a busca", async () => {
    payoutNow.value = new Error("falhou");
    await toReview();
    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar agendamento" })).toBeDisabled();
    payoutNow.value = { kind: "mercadopago" };
    fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Confirmar agendamento" })).toBeEnabled());
  });

  it("quando a busca falha: avisa e fica sem link", async () => {
    payoutNow.value = new Error("falhou");
    await toReview();
    expect((await screen.findAllByText("Não deu para conferir por onde recebe.")).length).toBeGreaterThan(0);
    expect(packageSale()).toMatchObject({ via: "paid" });
  });
});

describe("Sinal acompanha o total", () => {
  const value = (n: string) => (document.querySelector(`input[name="${n}"]`) as HTMLInputElement).value;
  const deposit = () => value("depositAmount");
  const click = async (name: RegExp | string) =>
    fireEvent.click(await screen.findByRole("button", { name, hidden: true }));

  async function toReview() {
    open({ time: "09:00" });
    await click(/^Escova/);
    await click("Continuar");
    await screen.findByText("Tudo certo?");
  }
  async function askDeposit(typed?: string, segment?: string) {
    await click(/Sinal/);
    if (segment) await click(segment);
    if (typed) fireEvent.change(await screen.findByLabelText("Valor do sinal"), { target: { value: typed } });
    await click("Pronto");
  }
  async function discount(pct: string) {
    await click(/Desconto/);
    fireEvent.change(await screen.findByLabelText("Desconto em porcentagem"), { target: { value: pct } });
    await click("Aplicar");
  }

  it("o sinal em % é recalculado quando entra um desconto", async () => {
    await toReview();
    await askDeposit();
    await waitFor(() => expect(deposit()).toBe("24,00"));
    await discount("50");
    await waitFor(() => expect(deposit()).toBe("12,00"));
  });

  it("o sinal em % é recalculado quando muda o serviço", async () => {
    await toReview();
    await askDeposit();
    await click("Trocar serviços");
    await click(/^Unha/);
    await click("Continuar");
    await waitFor(() => expect(deposit()).toBe("39,00"));
  });

  it("o valor digitado não muda; acima do total avisa e bloqueia o Agendar", async () => {
    await toReview();
    await askDeposit("50,00");
    await discount("50");
    expect(deposit()).toBe("50,00");
    expect(screen.getByText(/O sinal de .* é maior que o total/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar agendamento", hidden: true })).toBeDisabled();
  });

  it("o já recebido não muda; acima do total avisa e bloqueia o Agendar", async () => {
    await toReview();
    await askDeposit(undefined, "Já recebi");
    await discount("80");
    expect(deposit()).toBe("24,00");
    expect(screen.getByText(/O sinal de .* é maior que o total/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Confirmar agendamento", hidden: true })).toBeDisabled();
  });
});

describe("desconto vale sobre o pacote", () => {
  async function toReviewWithDiscount(pct: string) {
    open({ time: "09:00" });
    fireEvent.click(await screen.findByRole("button", { name: /Pacote à venda/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    fireEvent.click(await screen.findByRole("button", { name: /Desconto/, hidden: true }));
    fireEvent.change(await screen.findByLabelText("Desconto em porcentagem"), { target: { value: pct } });
  }
  const hidden = (n: string) => (document.querySelector(`input[name="${n}"]`) as HTMLInputElement).value;

  it("10% reduz o preço do pacote e não vai como desconto do horário", async () => {
    await toReviewWithDiscount("10");
    fireEvent.click(screen.getByRole("button", { name: "Aplicar" }));
    await waitFor(() => expect(JSON.parse(hidden("packageSale")).priceCents).toBe(13500));
    expect(hidden("discountKind")).toBe("");
    expect(hidden("discountValue")).toBe("");
    expect(screen.getAllByText("R$ 135,00", { selector: "b" }).length).toBeGreaterThan(0);
  });

  it("100% dá erro de desconto maior que o pacote", async () => {
    await toReviewWithDiscount("100");
    expect(screen.getByText("Desconto maior que o pacote")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Aplicar" })).toBeDisabled();
  });
});

describe("validade do pacote", () => {
  it("sem validDays no modelo usa o padrão da carteira", async () => {
    open({ time: "09:00" });
    fireEvent.click(await screen.findByRole("button", { name: /Pacote à venda/ }));
    fireEvent.click(screen.getByRole("button", { name: "Continuar" }));
    expect(await screen.findByText(/Vale até \d\d\/\d\d/)).toBeInTheDocument();
  });
});
