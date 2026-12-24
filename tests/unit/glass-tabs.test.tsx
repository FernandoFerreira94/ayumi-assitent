import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinanceTabs } from "@/features/finance/FinanceTabs";
import { setGlass } from "@/features/glass/useGlass";
import { PlansTabs } from "@/features/wallet/PlansTabs";

vi.mock("@/components/liquid-glass/glass-lens", () => ({ GlassLens: () => <canvas data-testid="lente" /> }));
afterEach(() => setGlass(false));

describe("abas com vidro", () => {
  it("sem a chave, o HTML das abas é o de hoje", () => {
    render(<PlansTabs initial="clientes" panels={{}} />);
    const lista = screen.getByRole("tablist", { name: "Planos" });
    expect(lista.className).toBe("glass mb-3 flex gap-1 rounded-full p-1");
    expect(lista.querySelector("[data-glass-highlight]")).toBeNull();
    expect(screen.queryByTestId("lente")).toBeNull();
  });
  it("com a chave, continua tablist e a marca acompanha a aba", async () => {
    setGlass(true);
    render(<PlansTabs initial="clientes" panels={{}} />);
    await userEvent.click(screen.getByRole("tab", { name: "Pacotes" }));
    const aba = screen.getByRole("tab", { name: "Pacotes" });
    expect(aba).toHaveAttribute("aria-selected", "true");
    expect(aba.querySelector("[data-glass-highlight]")).not.toBeNull();
    expect(document.querySelectorAll("[data-glass-highlight]")).toHaveLength(1);
    expect(await screen.findByTestId("lente")).toBeInTheDocument();
  });
  it("Financeiro continua sendo links", () => {
    setGlass(true);
    render(<FinanceTabs active="equipe" month="2026-12" />);
    expect(screen.getByRole("link", { name: "Equipe" })).toHaveAttribute("aria-current", "page");
  });
});
