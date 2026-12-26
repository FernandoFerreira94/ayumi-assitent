// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TopBanner } from "@/features/shell/TopBanner";
import { UsageBanner } from "@/features/shell/UsageBanner";
import type { UsageView } from "@/features/whatsapp/usage-view";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const usage = (extra: Partial<UsageView> = {}): UsageView => ({
  level: "warn",
  used: 960,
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

const WARN = "Você já usou 80% das mensagens deste mês.";
const STOP_BUY = "Suas mensagens pararam. Compre um pacote para voltar a enviar.";
const STOP_WAIT = "Suas mensagens pararam. Elas voltam no dia 1º.";
const link = () => screen.queryByRole("link");
const href = (name: string) => screen.getByRole("link", { name }).getAttribute("href");

describe("UsageBanner", () => {
  it("abaixo de 80% não há faixa", () => {
    const { container } = render(<UsageBanner view={usage({ level: "ok" })} paysPlan />);
    expect(container.innerHTML).toBe("");
  });

  it("80%: a dona é avisada e pode comprar", () => {
    render(<UsageBanner view={usage()} paysPlan />);
    expect(screen.getByRole("status").textContent).toContain(WARN);
    expect(href("Comprar")).toBe("/ajustes/whatsapp?comprar=1");
  });

  it("80% sem poder comprar: aviso sem link", () => {
    render(<UsageBanner view={usage({ canBuy: false })} paysPlan />);
    screen.getByText(WARN);
    expect(link()).toBeNull();
  });

  it("80%: gerente não vê nada", () => {
    const { container } = render(<UsageBanner view={usage({ canBuy: false })} paysPlan={false} />);
    expect(container.innerHTML).toBe("");
  });

  it("100% podendo comprar", () => {
    render(<UsageBanner view={usage({ level: "stop" })} paysPlan />);
    expect(screen.getByRole("alert").textContent).toContain(STOP_BUY);
    expect(href("Comprar")).toBe("/ajustes/whatsapp?comprar=1");
  });

  it("100% sem poder comprar: diz quando volta, sem link", () => {
    render(<UsageBanner view={usage({ level: "stop", canBuy: false })} paysPlan={false} />);
    screen.getByText(STOP_WAIT);
    expect(link()).toBeNull();
  });

  it.each([
    ["past_due", "Seu plano está com o pagamento atrasado. As mensagens estão paradas."],
    ["no_plan", "Sem plano ativo, as mensagens ficam paradas."],
    ["individual", "O plano Individual não inclui o WhatsApp oficial."],
  ] as const)("plano em pausa (%s): o motivo, e Ver plano só para a dona", (paused, text) => {
    const view = usage({ paused, level: "stop", canBuy: false });
    render(<UsageBanner view={view} paysPlan />);
    screen.getByText(text);
    expect(href("Ver plano")).toBe("/ajustes/plano");
    cleanup();
    render(<UsageBanner view={view} paysPlan={false} />);
    screen.getByText(text);
    expect(link()).toBeNull();
  });

  it("no app da loja não há convite para comprar nem link de plano", () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("Mozilla/5.0 (Linux; Android 15) BubblyApp/1.0");
    render(<UsageBanner view={usage({ level: "stop" })} paysPlan />);
    screen.getByText(STOP_WAIT);
    expect(link()).toBeNull();
    cleanup();
    render(<UsageBanner view={usage({ paused: "past_due", level: "stop", canBuy: false })} paysPlan />);
    expect(link()).toBeNull();
  });
});

describe("TopBanner", () => {
  it("no servidor, sem convite para pagar: o aparelho ainda não foi reconhecido", () => {
    expect(renderToStaticMarkup(<TopBanner text="Frase." cta="Assinar" />)).toBe(
      '<div role="status" class="mx-3 mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-soft px-4 py-2 text-sm font-bold md:mx-0 md:mt-0"><span>Frase.</span><a class="text-primary-text underline-offset-2 hover:underline" href="/ajustes/plano">Ver plano</a></div>',
    );
  });

  it("no navegador, sem destino próprio, leva ao pagamento", () => {
    render(<TopBanner text="Frase." cta="Assinar" />);
    expect(href("Assinar")).toBe("/assinar");
  });
});
