import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SETUP_STEPS } from "@/features/team/setup-checklist";

const dismiss = vi.hoisted(() => vi.fn(async () => ({ ok: true as const, data: undefined })));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("@/features/team/actions", () => ({ dismissTeamSetup: dismiss }));
vi.mock("@/components/feedback/toast", () => ({ notify: { success: vi.fn(), error: vi.fn() } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

const { TeamSetupCard } = await import("@/features/team/TeamSetupCard");

/** Cartão "Monte sua equipe" (prancha tela 7). */
describe("TeamSetupCard", () => {
  const steps = SETUP_STEPS.map((step, i) => ({ step, done: i < 3 }));

  it("N de 7, o próximo em destaque e cada passo leva à tela certa", () => {
    render(<TeamSetupCard steps={steps} doneCount={3} accepted={2} />);
    expect(screen.getByText("3 de 7")).toBeInTheDocument();
    expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
    expect(screen.queryByRole("link")).not.toBeInTheDocument(); // começa recolhido
    fireEvent.click(screen.getByRole("button", { name: /Monte sua equipe/ }));
    expect(screen.getByText("2 aceitaram")).toBeInTheDocument();
    const next = screen.getByRole("link", { name: /Papel e vínculo/ });
    expect(next).toHaveAttribute("aria-current", "step");
    expect(next).toHaveAttribute("href", "/equipe");
    expect(screen.getByRole("link", { name: /Recursos do estabelecimento/ })).toHaveAttribute("href", "/recursos");
    expect(screen.getByRole("link", { name: /Conectar o WhatsApp/ })).toHaveAttribute("href", "/ajustes/whatsapp");
  });

  it("Fazer depois dispensa e atualiza a tela", async () => {
    render(<TeamSetupCard steps={steps} doneCount={3} accepted={0} />);
    fireEvent.click(screen.getByRole("button", { name: /Monte sua equipe/ }));
    fireEvent.click(screen.getByRole("button", { name: "Fazer depois" }));
    await waitFor(() => expect(dismiss).toHaveBeenCalled());
    expect(refresh).toHaveBeenCalled();
  });
});
