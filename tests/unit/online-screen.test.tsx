// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { LinkGlassProvider } from "@/features/public-booking/LinkGlass";
import { OnlineScreen } from "@/features/public-booking/online/OnlineScreen";
import type { OnlineView } from "@/features/public-booking/online-view";

const h = vi.hoisted(() => ({
  replace: vi.fn(),
  push: vi.fn(),
  success: vi.fn(),
  problem: vi.fn(),
  patch: vi.fn(),
  turnOn: vi.fn(),
  toggle: vi.fn(),
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: h.replace, push: h.push, refresh: vi.fn() }) }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: h.success, problem: h.problem, error: h.problem } }));
vi.mock("@/components/liquid-glass/glass-layer", () => ({ GlassLayer: () => null }));
vi.mock("@/components/liquid-glass/glass-lens", () => ({ GlassLens: () => null }));
vi.mock("@/features/public-booking/actions", () => ({
  updatePublicSettingsAction: h.patch,
  turnOnPublicBookingAction: h.turnOn,
  togglePublicBookingAction: h.toggle,
}));

beforeAll(() => {
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} })) as never;
});
beforeEach(() => {
  for (const f of Object.values(h)) f.mockReset();
  for (const f of [h.patch, h.turnOn, h.toggle]) f.mockResolvedValue({ ok: true });
});
afterEach(() => cleanup());

const active = { status: "active", liveMode: true, connectedAt: new Date() };
const base: OnlineView = {
  on: true,
  slug: "studio-da-maria",
  needsOk: false,
  whatsappConnected: true,
  windowDays: 14,
  payFull: false,
  waitlistOn: true,
  payOnline: true,
  waitlistCount: 0,
  services: [{ id: "s1", name: "Unha em gel", durationMin: 60, priceCents: 15000, visible: true, depositRequired: false }],
  suggestedSlug: null,
  mpEnabled: true,
  account: active,
  acceptCard: true,
  inUse: "mercadopago",
  pixMasked: "final 4321",
  deposit: false,
  depositPct: 30,
};
const show = (over: Partial<OnlineView> = {}, flash: "ok" | null = null) =>
  render(
    <LinkGlassProvider value>
      <OnlineScreen view={{ ...base, ...over }} flash={flash} />
    </LinkGlassProvider>,
  );
const receive = () => screen.getByRole("region", { name: "Como você recebe" });

describe("tela nova de Agendamento online", () => {
  const href = "/pagamentos?aba=configurar&de=link";
  const change = (name: RegExp) => within(receive()).getByRole("link", { name });

  it("mostra o meio em uso e leva a Pagamentos para mudar, sem editar aqui", () => {
    show({ deposit: true });
    expect(change(/^Mudar como você recebe: Mercado Pago/)).toHaveAttribute("href", href);
    for (const name of ["Usar", "Conectar", "Cadastrar", "Mudar o valor do sinal"])
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Sinal de 30%" })).toBeChecked();
  });

  it("conexão caída com chave: avisa e mostra o Pix em uso", () => {
    show({ account: { ...active, status: "revoked" }, inUse: "pix" });
    expect(screen.getByText("A conexão do Mercado Pago caiu. Usando o seu Pix.")).toBeInTheDocument();
    expect(change(/^Mudar como você recebe: Meu Pix/)).toHaveAttribute("href", href);
  });

  it("conexão caída sem chave: nada em uso e não há o que cobrar", () => {
    show({ account: { ...active, status: "revoked" }, inUse: null, pixMasked: null });
    expect(screen.getByText("A conexão caiu. O link não consegue cobrar.")).toBeInTheDocument();
    expect(screen.queryByText("Cobrar ao agendar")).not.toBeInTheDocument();
    expect(change(/^Escolher como você recebe/)).toHaveAttribute("href", href);
    expect(screen.getByText("Enquanto isso, você pode usar o seu Pix.")).toBeInTheDocument();
  });

  it("sem meio de receber, 'Cobrar ao agendar' não aparece", () => {
    show({ account: null, inUse: null, pixMasked: null });
    expect(screen.queryByText("Cobrar ao agendar")).not.toBeInTheDocument();
    expect(change(/^Escolher como você recebe/)).toHaveAttribute("href", href);
    expect(screen.getByText("Sem isso, o cliente paga no atendimento.")).toBeInTheDocument();
  });

  it("Eu aprovo troca o bloco de cobrança pelo aviso", () => {
    show();
    expect(screen.getByRole("radiogroup", { name: "Cobrar ao agendar" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("radio", { name: "Eu aprovo" }));
    expect(screen.getByText("Você decide se cobra ao aprovar cada pedido.")).toBeInTheDocument();
    expect(screen.queryByRole("radiogroup", { name: "Cobrar ao agendar" })).not.toBeInTheDocument();
    expect(h.patch).toHaveBeenCalledWith({ needsOk: true });
  });

  it("sem Mercado Pago ligado no servidor, a linha dele some", () => {
    show({ mpEnabled: false, account: null, inUse: "pix" });
    expect(screen.queryByText("Mercado Pago")).not.toBeInTheDocument();
  });

  it("erro ao salvar devolve a escolha anterior", async () => {
    h.patch.mockResolvedValue({ ok: false, code: "UNKNOWN" });
    show();
    fireEvent.click(screen.getByRole("radio", { name: "30 dias" }));
    expect(screen.getByRole("radio", { name: "30 dias" })).toBeChecked();
    await waitFor(() => expect(screen.getByRole("radio", { name: "14 dias" })).toBeChecked());
    expect(h.problem).toHaveBeenCalled();
    expect(h.success).not.toHaveBeenCalled();
  });

  it("dois ajustes seguidos mandam cada um só o seu campo", async () => {
    show();
    fireEvent.click(screen.getByRole("radio", { name: "Sinal de 30%" }));
    fireEvent.click(screen.getByRole("switch", { name: "Cliente pode pagar tudo" }));
    expect(h.patch.mock.calls).toEqual([[{ deposit: true }], [{ payFull: true }]]);
    await waitFor(() => expect(h.success).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("radio", { name: "Sinal de 30%" })).toBeChecked();
    expect(screen.getByRole("switch", { name: "Cliente pode pagar tudo" })).toBeChecked();
  });

  it("sem WhatsApp, o botão leva a conectar", () => {
    show({ whatsappConnected: false, on: false });
    fireEvent.click(screen.getByRole("button", { name: "Conectar o WhatsApp" }));
    expect(h.push).toHaveBeenCalledWith("/ajustes/whatsapp");
    expect(screen.queryByRole("button", { name: "Ligar meu link" })).not.toBeInTheDocument();
  });

  it("primeira vez: Ligar usa o endereço sugerido", async () => {
    show({ on: false, slug: null, suggestedSlug: "studio-da-maria" });
    fireEvent.click(screen.getByRole("button", { name: "Ligar meu link" }));
    expect(h.turnOn).toHaveBeenCalledWith("studio-da-maria");
    await waitFor(() => expect(screen.getByText("Seu link está no ar")).toBeInTheDocument());
  });

  it("volta do Mercado Pago avisa uma vez e limpa o endereço", () => {
    show({}, "ok");
    expect(h.success).toHaveBeenCalledWith("Mercado Pago conectado", "Já está em uso no seu link.");
    expect(h.replace).toHaveBeenCalledWith("/ajustes/agendamento", { scroll: false });
  });
});
