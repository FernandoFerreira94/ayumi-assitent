import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/ui/GlassFill", () => ({ GlassFill: () => <i data-testid="vidro" /> }));

import { setGlass } from "@/features/glass/useGlass";
import { ReadOnlyBanner } from "@/features/shell/ReadOnlyBanner";
import { UsageBanner } from "@/features/shell/UsageBanner";
import type { UsageView } from "@/features/whatsapp/usage-view";

const stop = { level: "stop", paused: null, canBuy: true } as UsageView;
beforeEach(() => setGlass(true));
afterEach(() => act(() => setGlass(false)));

describe("faixas do alto em vidro (prancha 2)", () => {
  it("conta só para consulta: flutua, com desenho e Reativar como botão", () => {
    render(<ReadOnlyBanner until={null} />);
    const faixa = screen.getByRole("status");
    expect(faixa).toHaveClass("faixa-lugar");
    expect(faixa).toHaveTextContent("Conta só para consulta.");
    expect(faixa.querySelector("svg")).not.toBeNull();
    expect(screen.getByRole("link")).toHaveClass("botao-vidro");
  });

  it("mensagens paradas: continua falando na hora, no lugar abaixo da faixa do plano", () => {
    render(<UsageBanner view={stop} paysPlan />);
    const faixa = screen.getByRole("alert");
    expect(faixa).toHaveAttribute("data-vaga", "uso");
    expect(faixa).toHaveTextContent("Suas mensagens pararam.");
  });

  it("sem a chave é a faixa de sempre", () => {
    act(() => setGlass(false));
    render(<ReadOnlyBanner until={null} />);
    expect(screen.getByRole("status")).toHaveClass("bg-soft");
    expect(screen.queryByTestId("vidro")).toBeNull();
  });
});
