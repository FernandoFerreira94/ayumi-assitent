import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const loadTemplates = vi.fn();
const sell = vi.fn();
const shortcuts = vi.fn();
const resend = vi.fn();

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({
  notify: { error: vi.fn(), success: vi.fn(), warning: vi.fn(), info: vi.fn() },
}));
vi.mock("@/features/wallet/actions", () => ({
  loadPackageTemplates: (...a: unknown[]) => loadTemplates(...a),
  sellPackageAction: (...a: unknown[]) => sell(...a),
  packageLinkShortcutsAction: (...a: unknown[]) => shortcuts(...a),
  resendPackageLinkAction: (...a: unknown[]) => resend(...a),
  createPackageTemplateAction: vi.fn(),
  updatePackageTemplateAction: vi.fn(),
}));

import { SellPackageSheet } from "@/features/wallet/PackageSheets";

// Folha adaptável lê matchMedia; jsdom não tem
window.matchMedia ??= ((q: string) =>
  ({
    matches: false,
    media: q,
    addEventListener() {},
    removeEventListener() {},
  }) as unknown as MediaQueryList) as typeof window.matchMedia;

const template = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Pacote 5 sessões",
  status: "running",
  pricedCents: 22500,
  sessionsTotal: 5,
  services: [],
  facts: { saveCents: 0 },
  fullCents: 25000,
  offPct: 10,
  saveCents: 2500,
  left: null,
  promo: "",
  preview: "",
};
const TOMORROW = { key: "tomorrow", date: "2030-12-10", time: "09:00", label: "Amanhã 9h" };
const FIRST = { key: "first_session", date: "2030-12-12", time: "09:00", label: "Na 1ª sessão" };

function open(props: { linkEnabled?: boolean; phone?: string } = {}) {
  render(<SellPackageSheet clientId="c1" clientName="Ana Souza" nested={false} onSold={vi.fn()} {...props} />);
  fireEvent.click(screen.getByRole("button", { name: "Vender pacote" }));
  return screen.findByRole("radio", { name: /Pacote 5 sessões/ });
}
const btn = (name: string | RegExp) => screen.getByRole("button", { name });
const forma = () => screen.getByRole("group", { name: "Forma de pagamento do pacote" });

beforeEach(() => {
  vi.clearAllMocks();
  loadTemplates.mockResolvedValue({ ok: true, data: { templates: [template] } });
  shortcuts.mockResolvedValue({ ok: true, data: [TOMORROW, FIRST] });
  sell.mockResolvedValue({
    ok: true,
    data: { name: "x", sessions: 5, expiresOn: "01/03", clientPackageId: "p1", link: "sent" },
  });
});

describe("SellPackageSheet: forma Link", () => {
  it("balcão (sem Mercado Pago) não muda nada: Pix, Dinheiro, Cartão e o mesmo texto", async () => {
    await open({ linkEnabled: false, phone: "(11) 99999-0000" });
    expect(Array.from(forma().querySelectorAll("button")).map((b) => b.textContent)).toEqual([
      "Pix",
      "Dinheiro",
      "Cartão",
    ]);
    expect(screen.getByText("Pago agora. As sessões são usadas sozinhas ao agendar.")).toBeInTheDocument();
    expect(btn("Vender")).toBeInTheDocument();
    expect(screen.queryByText("Total a cobrar no link")).not.toBeInTheDocument();
  });

  it("sem telefone, o Link não aparece mesmo com Mercado Pago", async () => {
    await open({ linkEnabled: true, phone: "" });
    expect(screen.queryByRole("button", { name: "Link" })).not.toBeInTheDocument();
  });

  it("com Mercado Pago e telefone, Link é o quarto chip", async () => {
    await open({ linkEnabled: true, phone: "(11) 99999-0000" });
    expect(Array.from(forma().querySelectorAll("button")).map((b) => b.textContent)).toEqual([
      "Pix",
      "Dinheiro",
      "Cartão",
      "Link",
    ]);
  });

  it("Link mostra o total com o preço, o aviso do WhatsApp e o botão Vender e enviar link", async () => {
    await open({ linkEnabled: true, phone: "(11) 99999-0000" });
    fireEvent.click(btn("Link"));
    expect(screen.getByText("Ela paga pelo link. As sessões liberam quando cair.")).toBeInTheDocument();
    expect(screen.getByLabelText("Total a cobrar no link")).toHaveValue("225,00");
    expect(screen.getByText("pode mudar")).toBeInTheDocument();
    expect(screen.getByText("Quando enviar")).toBeInTheDocument();
    expect(btn("Agora")).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByText("Vai pelo WhatsApp para (11) 99999-0000. Pix ou cartão, pelo Mercado Pago."),
    ).toBeInTheDocument();
    fireEvent.click(btn("Vender e enviar link"));
    await waitFor(() =>
      expect(sell).toHaveBeenCalledWith({
        clientId: "c1",
        templateId: template.id,
        method: "link",
        chargeCents: 22500,
      }),
    );
  });

  it("valor vazio bloqueia o botão", async () => {
    await open({ linkEnabled: true, phone: "(11) 99999-0000" });
    fireEvent.click(btn("Link"));
    fireEvent.change(screen.getByLabelText("Total a cobrar no link"), { target: { value: "" } });
    expect(btn("Vender e enviar link")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Total a cobrar no link"), { target: { value: "0" } });
    expect(btn("Vender e enviar link")).toBeDisabled();
  });

  it("Agendar mostra os atalhos, o resumo e troca o botão", async () => {
    await open({ linkEnabled: true, phone: "(11) 99999-0000" });
    fireEvent.click(btn("Link"));
    await waitFor(() => expect(shortcuts).toHaveBeenCalledWith("c1"));
    fireEvent.click(btn("Agendar"));
    expect(screen.getByText("O link sai sozinho no horário escolhido.")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: "Amanhã 9h" })).toBeInTheDocument();
    expect(btn("Na 1ª sessão")).toBeInTheDocument();
    expect(btn("Outra data")).toBeInTheDocument();
    fireEvent.click(btn("Amanhã 9h"));
    expect(screen.getByText("Ter, 10/12 · 09:00")).toBeInTheDocument();
    expect(screen.getByText("toque para mudar")).toBeInTheDocument();
    expect(
      screen.getByText('Até lá, a venda fica na carteira como "Link agendado". Dá para enviar antes ou cancelar.'),
    ).toBeInTheDocument();
    fireEvent.click(btn("Vender e agendar link"));
    await waitFor(() =>
      expect(sell).toHaveBeenCalledWith({
        clientId: "c1",
        templateId: template.id,
        method: "link",
        chargeCents: 22500,
        linkDate: "2030-12-10",
        linkTime: "09:00",
      }),
    );
  });

  it("sem sessão marcada, 'Na 1ª sessão' não aparece", async () => {
    shortcuts.mockResolvedValue({ ok: true, data: [TOMORROW] });
    await open({ linkEnabled: true, phone: "(11) 99999-0000" });
    fireEvent.click(btn("Link"));
    fireEvent.click(btn("Agendar"));
    await screen.findByRole("button", { name: "Amanhã 9h" });
    expect(screen.queryByRole("button", { name: "Na 1ª sessão" })).not.toBeInTheDocument();
  });

  it("envio que falha mantém a venda e oferece Reenviar link", async () => {
    sell.mockResolvedValue({
      ok: true,
      data: { name: "x", sessions: 5, expiresOn: "01/03", clientPackageId: "p1", link: "send_failed" },
    });
    resend.mockResolvedValue({ ok: true, data: undefined });
    await open({ linkEnabled: true, phone: "(11) 99999-0000" });
    fireEvent.click(btn("Link"));
    fireEvent.click(btn("Vender e enviar link"));
    expect(await screen.findByText(/o link não saiu/)).toBeInTheDocument();
    // O aviso aparece antes de a transição acabar: o botão ainda pode dizer "Enviando…"
    fireEvent.click(await screen.findByRole("button", { name: "Reenviar link" }));
    await waitFor(() => expect(resend).toHaveBeenCalledWith("p1"));
  });

  it("'Na 1ª sessão' escolhe o dia da sessão, mesmo fora do alcance dos botões, e vende com ele", async () => {
    await open({ linkEnabled: true, phone: "(11) 99999-0000" });
    fireEvent.click(btn("Link"));
    fireEvent.click(btn("Agendar"));
    fireEvent.click(await screen.findByRole("button", { name: "Na 1ª sessão" }));
    expect(screen.getByText("Qui, 12/12 · 09:00")).toBeInTheDocument();
    // Dia longe de hoje: o seletor mostra esse dia marcado e as horas continuam ativas
    fireEvent.click(btn("Outra data"));
    expect(screen.getByRole("button", { name: "qui, 12/12" })).toHaveAttribute("aria-pressed", "true");
    expect(btn("12:00")).toBeEnabled();
    fireEvent.click(btn("Vender e agendar link"));
    await waitFor(() =>
      expect(sell).toHaveBeenCalledWith(expect.objectContaining({ linkDate: "2030-12-12", linkTime: "09:00" })),
    );
  });

  it("'Outra data' abre os botões de dia e hora e o resumo acompanha a escolha", async () => {
    await open({ linkEnabled: true, phone: "(11) 99999-0000" });
    fireEvent.click(btn("Link"));
    fireEvent.click(btn("Agendar"));
    fireEvent.click(btn("Outra data"));
    const days = screen.getByRole("group", { name: "Dia do link" }).querySelectorAll("button");
    fireEvent.click(days[days.length - 1]!);
    fireEvent.click(btn("18:00"));
    expect(screen.getByText("toque para mudar")).toBeInTheDocument();
    expect(screen.getByText(/· 18:00$/)).toBeInTheDocument();
    expect(btn("Vender e agendar link")).toBeEnabled();
  });
});

describe("SellPackageSheet: Planos (cliente escolhida na gaveta)", () => {
  const clients = [
    { id: "c1", label: "Ana Souza", phone: "(11) 99999-0000" },
    { id: "c2", label: "Bia Lima", phone: "" },
  ];
  const openPlans = () => {
    render(<SellPackageSheet clients={clients} linkEnabled nested={false} onSold={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Vender pacote" }));
  };

  it("usa o telefone da cliente escolhida; sem telefone, sem Link", async () => {
    openPlans();
    fireEvent.click(await screen.findByRole("button", { name: "Bia Lima" }));
    await screen.findByRole("radio", { name: /Pacote 5 sessões/ });
    expect(screen.queryByRole("button", { name: "Link" })).not.toBeInTheDocument();
  });

  it("com telefone mostra Link e a legenda com o número dela", async () => {
    openPlans();
    fireEvent.click(await screen.findByRole("button", { name: "Ana Souza" }));
    await screen.findByRole("radio", { name: /Pacote 5 sessões/ });
    fireEvent.click(btn("Link"));
    expect(
      screen.getByText("Vai pelo WhatsApp para (11) 99999-0000. Pix ou cartão, pelo Mercado Pago."),
    ).toBeInTheDocument();
    await waitFor(() => expect(shortcuts).toHaveBeenCalledWith("c1"));
  });
});
