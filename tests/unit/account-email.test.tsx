import { render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/salon/actions", () => ({ saveSalon: vi.fn() }));

vi.mock("@/features/google/actions", () => ({ createPassword: vi.fn() }));
vi.mock("@/components/ui/AdaptiveSheet", () => ({
  SidePanelClose: () => null,
  sheetClass: (_s: string, m: string) => m,
  useSheetSide: () => "bottom",
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

import { SalonForm } from "@/features/salon/SalonForm";

const initial = { name: "Estúdio Lua", ownerName: "Yumi", businessPhone: "", phoneFromWhatsapp: false, segments: [] };

describe("E-mail da conta em Meu perfil", () => {
  it("aparece no cartão Você, só para leitura", () => {
    const { container } = render(<SalonForm email="yumi@lua.test" hasPassword initial={initial} />);
    const you = within(screen.getByRole("region", { name: "Você" }));
    expect(you.getByText("E-mail cadastrado")).toBeInTheDocument();
    expect(you.getByText("yumi@lua.test")).toBeInTheDocument();
    // Fora do formulário salvo: a troca de e-mail não passa por aqui
    expect(container.querySelector('input[type="email"], [name="email"]')).toBeNull();
    // A senha se troca na folha; o botão não pode salvar o perfil
    expect(you.getByRole("button", { name: "Trocar senha" })).toHaveAttribute("type", "button");
  });
});
