// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OfficialCard } from "@/features/whatsapp/OfficialCard";
import { UsageCard } from "@/features/whatsapp/UsageCard";
import type { OfficialView } from "@/features/whatsapp/official";
import type { UsageView } from "@/features/whatsapp/usage-view";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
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
