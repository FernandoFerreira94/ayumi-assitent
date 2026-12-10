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
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: () => Promise.resolve({ ok: true, data: { templates: [template] } }),
  loadClientPackages: () =>
    Promise.resolve({ ok: true, data: { packages: [], boughtTemplateIds: [], pendingServiceIds: [] } }),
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
vi.mock("@/features/payments/actions", () => ({
  payoutAction: () => Promise.resolve({ kind: "mercadopago" }),
}));

import { BookingSteps } from "@/features/appointments/BookingSteps";

Element.prototype.scrollTo ??= () => {};

window.matchMedia ??= ((q: string) =>
  ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList) as typeof window.matchMedia;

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

beforeEach(() => vi.clearAllMocks());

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
  const packageSale = () =>
    JSON.parse((document.querySelector('input[name="packageSale"]') as HTMLInputElement).value);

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
