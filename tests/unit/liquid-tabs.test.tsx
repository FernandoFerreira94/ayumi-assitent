import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FinanceTabs } from "@/features/finance/FinanceTabs";
import { setGlass } from "@/features/glass/useGlass";
import { SalonTeamSwitch } from "@/features/payments/ui/PaymentsTabs";

vi.mock("@/components/liquid-glass/glass-lens", () => ({ GlassLens: () => <canvas data-testid="lente" /> }));
afterEach(() => setGlass(false));

// A gota só obedece ao toque quando as opções têm role="tab" (contrato do GlassLens)
describe("abas que são links, com vidro", () => {
  it("Financeiro vira tablist e marca a aba tocada antes de a página chegar", () => {
    setGlass(true);
    render(<FinanceTabs active="despesas" month="2026-12" />);
    const equipe = screen.getByRole("tab", { name: "Equipe" });
    expect(equipe).toHaveAttribute("aria-selected", "false");
    expect(equipe).toHaveAttribute("href", "/financeiro?m=2026-12&aba=equipe");
    fireEvent.click(equipe);
    expect(equipe).toHaveAttribute("aria-selected", "true");
    expect(equipe.querySelector("[data-glass-highlight]")).not.toBeNull();
    expect(screen.getByRole("tablist").hasAttribute("data-glass-host")).toBe(true);
  });
  it("Salão ou Equipe também", () => {
    setGlass(true);
    render(<SalonTeamSwitch current="salao" />);
    expect(screen.getByRole("tab", { name: "Salão" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("navigation", { name: "Salão ou Equipe" })).toBeInTheDocument();
  });
  it("sem vidro, continuam links", () => {
    render(<FinanceTabs active="equipe" month="2026-12" />);
    expect(screen.getByRole("link", { name: "Equipe" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("tablist")).toBeNull();
  });
});
