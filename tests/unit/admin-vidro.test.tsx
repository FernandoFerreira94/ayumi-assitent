import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AdminTicketTabs } from "@/features/chamados/ui/AdminTicketTabs";
import { setGlass } from "@/features/glass/useGlass";

vi.mock("@/components/liquid-glass/glass-lens", () => ({ GlassLens: () => <canvas data-testid="lente" /> }));
afterEach(() => setGlass(false));

describe("abas de Chamados", () => {
  it("sem a chave, não monta a lente", () => {
    render(<AdminTicketTabs current="voce" needsTeam={2} />);
    expect(screen.getByRole("link", { name: "Precisa de você 2" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByTestId("lente")).toBeNull();
  });
  it("com a chave, continua link e a marca fica na aba atual", async () => {
    setGlass(true);
    render(<AdminTicketTabs current="voce" needsTeam={0} />);
    const aba = screen.getByRole("link", { name: "Precisa de você" });
    expect(aba).toHaveAttribute("aria-current", "page");
    expect(aba.querySelector("[data-glass-highlight]")).not.toBeNull();
    expect(await screen.findByTestId("lente")).toBeInTheDocument();
  });
});
