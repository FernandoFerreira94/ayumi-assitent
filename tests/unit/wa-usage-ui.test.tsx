// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BuyPackSheet } from "@/features/whatsapp/BuyPackSheet";
import { PackConfirming } from "@/features/whatsapp/PackConfirming";
import { OfficialCard } from "@/features/whatsapp/OfficialCard";
import { UsageCard } from "@/features/whatsapp/UsageCard";
import { UsageSection } from "@/features/whatsapp/UsageSection";
import type { OfficialView } from "@/features/whatsapp/official";
import type { UsageView } from "@/features/whatsapp/usage-view";

const nav = vi.hoisted(() => {
  const refresh = vi.fn();
  // Um objeto só, como o roteador de verdade: quem depende dele não reinicia a cada render
  return { refresh, router: { refresh }, search: "" };
});
const actions = vi.hoisted(() => ({ buy: vi.fn(), sync: vi.fn() }));
vi.mock("next/navigation", () => ({
  useRouter: () => nav.router,
  useSearchParams: () => new URLSearchParams(nav.search),
}));
vi.mock("@/features/billing/pack-actions", () => ({ buyPackAction: actions.buy, syncMyPacksAction: actions.sync }));
vi.mock("@/features/whatsapp/meta-actions", () => ({ connectOfficial: vi.fn(), disconnectOfficial: vi.fn() }));
vi.mock("@/lib/use-media", () => ({ useIsWide: () => false }));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const usage = (extra: Partial<UsageView> = {}): UsageView => ({
  level: "ok",
  used: 940,
  limit: 1200,
  packLimit: 0,
  packCount: 0,
  packLastDay: null,
  month: "2026-12",
  paused: null,
  canBuy: true,
  newPackLastDay: "2027-01-31",
  ...extra,
});

const bar = () => screen.getByRole("progressbar", { name: "Mensagens usadas" });

describe("UsageCard", () => {
  it("diz o mês, quanto usou, o que cada envio gasta e oferece comprar", () => {
    const onBuy = vi.fn();
    const { container } = render(<UsageCard view={usage({ used: 960, level: "warn" })} paysPlan onBuy={onBuy} />);
    screen.getByText("Mensagens de dezembro");
    expect(container.textContent).toContain("960 de 1.200 usadas");
    expect(bar().getAttribute("aria-valuenow")).toBe("960");
    screen.getByText("Lembrete, confirmação e resposta gastam 1.");
    screen.getByText("Divulgação e parabéns automático gastam 10.");
    fireEvent.click(screen.getByRole("button", { name: "Comprar mensagens" }));
    expect(onBuy).toHaveBeenCalledOnce();
  });

  it("uso acima do limite não passa de 100% da barra", () => {
    render(<UsageCard view={usage({ used: 2000, level: "stop" })} paysPlan />);
    expect(bar().getAttribute("aria-valuenow")).toBe("1200");
    expect((bar().firstElementChild as HTMLElement).style.width).toBe("100%");
  });

  it("sem poder comprar: nada de Comprar nem preço", () => {
    const { container } = render(<UsageCard view={usage({ canBuy: false })} paysPlan={false} onBuy={vi.fn()} />);
    expect(container.innerHTML).not.toContain("Comprar");
    expect(container.innerHTML).not.toContain("R$");
  });

  it("enquanto a folha de compra não existe, não há botão sem ação", () => {
    render(<UsageCard view={usage()} paysPlan />);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("um pacote e vários pacotes", () => {
    render(<UsageCard view={usage({ limit: 1700, packLimit: 500, packCount: 1, packLastDay: "2027-01-31" })} paysPlan />);
    screen.getByText("Inclui 500 do pacote, que vale até 31/01.");
    cleanup();
    render(<UsageCard view={usage({ limit: 2700, packLimit: 1500, packCount: 2, packLastDay: "2026-12-31" })} paysPlan />);
    screen.getByText("Inclui 1.500 de pacotes. O primeiro vence em 31/12.");
  });

  it.each([
    ["past_due", "Seu plano está com o pagamento atrasado. As mensagens estão paradas."],
    ["no_plan", "Sem plano ativo, as mensagens ficam paradas."],
    ["individual", "O plano Individual não inclui o WhatsApp oficial."],
  ] as const)("pausado (%s): o motivo no lugar da barra, com o link só para a dona", (paused, text) => {
    const view = usage({ paused, canBuy: false, level: "stop", limit: 0 });
    render(<UsageCard view={view} paysPlan />);
    screen.getByText(text);
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(screen.getByRole("link", { name: "Ver plano" }).getAttribute("href")).toBe("/ajustes/plano");
    cleanup();
    render(<UsageCard view={view} paysPlan={false} />);
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("no app da loja: sem Comprar e sem Ver plano", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 15) BubblyApp/1.0");
    render(<UsageCard view={usage()} paysPlan onBuy={vi.fn()} />);
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    render(<UsageCard view={usage({ paused: "past_due", canBuy: false })} paysPlan />);
    expect(screen.queryByRole("link")).toBeNull();
  });
});

describe("OfficialCard sem saldo", () => {
  const view: OfficialView = {
    paidByBubbly: true,
    status: "connected",
    phone: "+55 11 93333-4444",
    name: "Studio Ana",
    approved: 9,
    total: 9,
    pending: false,
    quality: "Boa",
    downReason: null,
    notices: [],
    signup: null,
  };
  const STOPPED =
    "O Bubbly não envia nada até ter saldo. As mensagens das clientes continuam chegando, e você pode responder pelo app do WhatsApp no celular.";

  it("troca Avisos aprovados pelo que acontece sem saldo", () => {
    render(<OfficialCard view={view} stopped />);
    screen.getByText(STOPPED);
    expect(screen.queryByText("Avisos aprovados")).toBeNull();
  });

  it("com saldo, segue como antes", () => {
    render(<OfficialCard view={view} />);
    screen.getByText("Avisos aprovados");
    expect(screen.queryByText(STOPPED)).toBeNull();
  });
});

// A folha do projeto (vaul) não liga o nome ao título: confere os dois
const sheet = () => {
  screen.getByRole("dialog");
  screen.getByRole("heading", { name: "Comprar mensagens" });
};
const pay = (price: string) => screen.getByRole("button", { name: new RegExp(`^Pagar R\\$\\s${price}$`) }) as HTMLButtonElement;

describe("BuyPackSheet", () => {
  // Com chaves: o beforeEach trata função devolvida como limpeza, e chamaria o mock
  beforeEach(() => {
    actions.buy.mockReset();
  });
  const open = () => render(<BuyPackSheet open onClose={vi.fn()} lastDay="2027-01-31" />);
  const radio = (name: RegExp) => screen.getByRole("radio", { name }) as HTMLInputElement;

  it("começa em 500 no Pix, com a validade, e o valor do botão segue o pacote", () => {
    open();
    sheet();
    expect(radio(/^500 mensagens/).checked).toBe(true);
    expect(radio(/^Pix$/).checked).toBe(true);
    screen.getByText("Vale até 31 de janeiro, o fim do mês que vem. As do plano são usadas primeiro.");
    screen.getByText("Pagamento único pelo Mercado Pago. O saldo entra quando o pagamento é confirmado.");
    pay("44,90");
    fireEvent.click(radio(/^1\.000 mensagens/));
    pay("84,90");
  });

  it("erro da action aparece na folha e o botão volta", async () => {
    actions.buy.mockResolvedValue({ ok: false, code: "BILLING_UNAVAILABLE" });
    open();
    fireEvent.click(radio(/^1\.000 mensagens/));
    fireEvent.click(radio(/^Cartão$/));
    fireEvent.click(pay("84,90"));
    await screen.findByText("A assinatura não está disponível agora. Tente de novo em instantes.");
    expect(actions.buy).toHaveBeenCalledWith({ packId: "msgs_1000", method: "card" });
    expect(pay("84,90").disabled).toBe(false);
  });

  it("sem rede também avisa e libera o botão", async () => {
    actions.buy.mockImplementation(async () => {
      throw new Error("offline");
    });
    open();
    fireEvent.click(pay("44,90"));
    await screen.findByText("Sem conexão. Verifique a internet e tente de novo.");
    expect(pay("44,90").disabled).toBe(false);
  });

  it("indo para o Mercado Pago, fica ocupado", async () => {
    actions.buy.mockResolvedValue({ ok: true, data: { url: "#mp" } });
    open();
    fireEvent.click(pay("44,90"));
    const busy = screen.getByRole("button", { name: /Abrindo o Mercado Pago/ }) as HTMLButtonElement;
    await waitFor(() => expect(window.location.hash).toBe("#mp"));
    expect(busy.disabled).toBe(true);
    window.history.replaceState(null, "", "/");
  });
});

describe("UsageSection", () => {
  afterEach(() => {
    nav.search = "";
  });

  it("o botão do cartão e o ?comprar=1 abrem a folha", () => {
    render(<UsageSection view={usage()} paysPlan />);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Comprar mensagens" }));
    sheet();
    cleanup();
    nav.search = "comprar=1";
    render(<UsageSection view={usage()} paysPlan />);
    sheet();
  });

  it("sem canBuy, o ?comprar=1 não abre nada e não há Comprar nem preço", () => {
    nav.search = "comprar=1";
    render(<UsageSection view={usage({ canBuy: false })} paysPlan />);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.innerHTML).not.toContain("Comprar");
    expect(document.body.innerHTML).not.toContain("R$");
  });

  it("no app da loja, o ?comprar=1 não abre nada", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 15) BubblyApp/1.0");
    nav.search = "comprar=1";
    render(<UsageSection view={usage()} paysPlan />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});

describe("PackConfirming", () => {
  const PENDING = "O pagamento ainda não foi confirmado. O saldo entra sozinho quando for.";
  beforeEach(() => {
    vi.useFakeTimers();
    actions.sync.mockReset();
    nav.refresh.mockReset();
    window.history.replaceState(null, "", "/ajustes/whatsapp?comprou=1");
  });
  afterEach(() => {
    vi.useRealTimers();
    window.history.replaceState(null, "", "/");
  });
  const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  it("confirmou: limpa o endereço, atualiza a tela e para de perguntar", async () => {
    actions.sync
      .mockResolvedValueOnce({ ok: true, data: { confirmed: false } })
      .mockResolvedValue({ ok: true, data: { confirmed: true } });
    render(<PackConfirming />);
    await pass(0);
    screen.getByText("Confirmando o pagamento…");
    expect(window.location.search).toBe("?comprou=1");
    await pass(4000);
    expect(nav.refresh).toHaveBeenCalledOnce();
    expect(window.location.search).toBe("");
    expect(screen.queryByRole("status")).toBeNull();
    await pass(60_000);
    expect(actions.sync).toHaveBeenCalledTimes(2);
  });

  it("não confirmou em 60 s: avisa que o saldo entra sozinho", async () => {
    actions.sync.mockRejectedValueOnce(new Error("offline")).mockResolvedValue({ ok: true, data: { confirmed: false } });
    render(<PackConfirming />);
    await pass(56_000);
    expect(screen.queryByText(PENDING)).toBeNull();
    await pass(4000);
    screen.getByText(PENDING);
    expect(nav.refresh).toHaveBeenCalledOnce();
    expect(window.location.search).toBe("");
    await pass(20_000);
    expect(actions.sync).toHaveBeenCalledTimes(16);
  });
});
