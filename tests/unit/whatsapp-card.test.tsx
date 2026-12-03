import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WhatsAppCard } from "@/features/whatsapp/WhatsAppCard";
import { renewWhatsappPairing, startWhatsappPairing, whatsappStatus } from "@/features/whatsapp/actions";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/features/whatsapp/actions", () => ({
  whatsappStatus: vi.fn(),
  startWhatsappPairing: vi.fn(),
  renewWhatsappPairing: vi.fn(),
  disconnectWhatsapp: vi.fn(),
}));

// Celular: o aviso abre como folha (vaul); jsdom não tem captura de ponteiro, que o vaul chama ao tocar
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

const REVIEWED = "bubbly:whatsapp-msgs-reviewed";
const numero = (hidden = false) => screen.queryByRole("textbox", { name: "Número do WhatsApp do estabelecimento", hidden });

/** Fluxo de conectar sem o aviso (já revisou as mensagens nesta visita): o aviso tem os próprios testes. */
async function ligar() {
  sessionStorage.setItem(REVIEWED, "1");
  await userEvent.click(screen.getByRole("switch", { name: "WhatsApp" }));
  sessionStorage.clear();
  return screen.getByRole("textbox", { name: "Número do WhatsApp do estabelecimento" }) as HTMLInputElement;
}

const brief = [{ title: "Lembretes", icon: "clock", tint: "orange", on: 1, total: 2, edited: true }] as const;

describe("WhatsAppCard: aviso antes de conectar", () => {
  async function abrir() {
    sessionStorage.clear();
    render(<WhatsAppCard initial="other" messages={[...brief]} />);
    await userEvent.click(screen.getByRole("switch", { name: "WhatsApp" }));
  }

  it("mostra o que vai sair e ainda não pede o número", async () => {
    await abrir();
    expect(await screen.findByText("1 de 2 ligadas")).toBeTruthy();
    expect(screen.getByText("Seu texto")).toBeTruthy();
    expect(numero(true)).toBeNull();
  });

  it("fechar no X não liga", async () => {
    await abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Fechar" }));
    expect(numero(true)).toBeNull();
  });

  it("Já revisei, conectar segue para o número", async () => {
    await abrir();
    await userEvent.click(await screen.findByRole("button", { name: "Já revisei, conectar" }));
    expect(numero(true)).toBeTruthy();
  });

  it("Revisar mensagens leva à Central e não repete o aviso na visita", async () => {
    await abrir();
    const review = await screen.findByRole("link", { name: "Revisar mensagens" });
    expect(review.getAttribute("href")).toBe("/ajustes/mensagens");
    await userEvent.click(review);
    expect(sessionStorage.getItem(REVIEWED)).toBe("1");
    sessionStorage.clear();
  });
});

describe("WhatsAppCard", () => {
  it("traz o telefone do perfil no campo e deixa trocar", async () => {
    render(<WhatsAppCard initial="other" profilePhone="(11) 98765-4321" />);
    const input = await ligar();
    expect(input.value).toBe("(11) 98765-4321");
    expect(screen.getByText(/Número do seu perfil/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gerar código de conexão" })).toHaveProperty("disabled", false);

    await userEvent.clear(input);
    await userEvent.type(input, "21912345678");
    expect(input.value).toBe("(21) 91234-5678");
    expect(screen.queryByText(/Número do seu perfil/)).toBeNull();
  });

  it("sem telefone no perfil, campo vem vazio", async () => {
    render(<WhatsAppCard initial="other" />);
    const input = await ligar();
    expect(input.value).toBe("");
    expect(screen.queryByText(/Número do seu perfil/)).toBeNull();
  });

  it("passo a passo troca entre iPhone e Android", async () => {
    vi.mocked(startWhatsappPairing).mockResolvedValue({
      ok: true,
      data: { pairingCode: "ABCD1234", qr: null },
    } as never);
    vi.mocked(whatsappStatus).mockResolvedValue({ ok: true, data: { state: "connecting" } } as never);
    render(<WhatsAppCard initial="other" profilePhone="(11) 98765-4321" />);
    await ligar();
    await userEvent.click(screen.getByRole("button", { name: "Gerar código de conexão" }));

    // jsdom não é Android: começa no iPhone (a tela do código só aparece depois da resposta do action)
    expect(await screen.findByRole("radio", { name: "iPhone" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Aparelhos conectados", { selector: "b" })).toBeTruthy();

    await userEvent.click(screen.getByRole("radio", { name: "Android" }));
    expect(screen.getByRole("radio", { name: "Android" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByText("Dispositivos conectados", { selector: "b" })).toBeTruthy();
    expect(screen.queryByText("Aparelhos conectados", { selector: "b" })).toBeNull();
  });
});

describe("WhatsAppCard: timer do código e Gerar novo código", () => {
  let clock = 1_700_000_000_000;
  afterEach(() => vi.restoreAllMocks());

  /** Avança o relógio do aparelho e simula a volta do app para a frente (o iPhone congela timers). */
  function passa(ms: number) {
    clock += ms;
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
  }

  async function comCodigo() {
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    vi.mocked(startWhatsappPairing).mockResolvedValue({
      ok: true,
      data: { pairingCode: "ABCD1234", qr: null },
    } as never);
    vi.mocked(whatsappStatus).mockResolvedValue({ ok: true, data: { state: "connecting" } } as never);
    render(<WhatsAppCard initial="other" profilePhone="(11) 98765-4321" />);
    await ligar();
    await userEvent.click(screen.getByRole("button", { name: "Gerar código de conexão" }));
    // Espera a resposta do action virar a tela do código (no CI pode levar mais de um tick)
    await screen.findByRole("timer");
  }

  it("mostra o prazo em role=timer, fora de aria-live, e o card não é mais uma região viva", async () => {
    await comCodigo();
    const timer = screen.getByRole("timer");
    expect(timer).toHaveAttribute("aria-live", "off");
    expect(timer).toHaveTextContent("Vale por mais 0:40");
    expect(timer.closest("[aria-live='polite']")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent("");
    expect(screen.getByRole("button", { name: "Copiar código" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Gerar novo código" })).toBeEnabled();
  });

  it("perto de vencer avisa uma vez; vencido risca o código, desativa Copiar e destaca Gerar novo código", async () => {
    await comCodigo();
    passa(31_000);
    expect(screen.getByRole("timer")).toHaveTextContent("Vence em 0:09");
    expect(screen.getByRole("status")).toHaveTextContent("Faltam 10 segundos");

    passa(10_000);
    expect(screen.getByRole("timer")).toHaveTextContent("Código vencido");
    expect(screen.getByRole("status")).toHaveTextContent("O código venceu. Toque em Gerar novo código");
    expect(screen.getByLabelText("Código vencido A B C D 1 2 3 4")).toHaveClass("line-through");
    expect(screen.getByRole("button", { name: "Copiar código" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Gerar novo código" })).toHaveClass("btn-tint");
  });

  it("Gerar novo código: carregando e desativado, depois código novo com o prazo reiniciado", async () => {
    await comCodigo();
    passa(45_000);
    let resolve!: (v: unknown) => void;
    vi.mocked(renewWhatsappPairing).mockReturnValue(new Promise((r) => (resolve = r)) as never);
    await userEvent.click(screen.getByRole("button", { name: "Gerar novo código" }));

    const busy = await screen.findByRole("button", { name: "Gerando código…" });
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Copiar código" })).toBeDisabled();
    expect(renewWhatsappPairing).toHaveBeenCalledWith("(11) 98765-4321", "ABCD1234");
    expect(renewWhatsappPairing).toHaveBeenCalledTimes(1);

    await act(async () => resolve({ ok: true, data: { pairingCode: "WXYZ9876", qr: null } }));
    expect(await screen.findByLabelText("Código W X Y Z 9 8 7 6")).toBeTruthy();
    expect(screen.getByRole("timer")).toHaveTextContent("Vale por mais 0:40");
    expect(screen.getByRole("button", { name: "Copiar código" })).toBeEnabled();
  });

  it("erro ao gerar: caixa de erro com Tentar de novo e o código antigo vale como vencido", async () => {
    await comCodigo();
    vi.mocked(renewWhatsappPairing).mockResolvedValue({ ok: false, code: "WHATSAPP_UNAVAILABLE" } as never);
    await userEvent.click(screen.getByRole("button", { name: "Gerar novo código" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Não conseguimos falar com o WhatsApp agora");
    expect(await screen.findByRole("button", { name: "Tentar de novo" })).toHaveClass("btn-tint");
    expect(screen.getByRole("timer")).toHaveTextContent("Código vencido");
    expect(screen.getByRole("button", { name: "Copiar código" })).toBeDisabled();
  });
});
