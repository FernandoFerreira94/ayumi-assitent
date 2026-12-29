import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ProfileRows } from "@/features/salon/ProfileRows";

vi.mock("@/features/salon/actions", () => ({ savePerson: vi.fn(), exportMyData: vi.fn() }));
vi.mock("@/features/google/actions", () => ({ createPassword: vi.fn() }));
vi.mock("@/components/ui/AdaptiveSheet", () => ({
  SidePanelClose: () => null,
  SHEET_SCROLL: "",
  sheetClass: (_s: string, m: string) => m,
  useSheetSide: () => "bottom",
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

describe("linhas de Meu perfil", () => {
  it("responsável: nome, e-mail e senha, baixar dados e sair; o e-mail é só leitura", () => {
    const { container } = render(<ProfileRows email="yumi@lua.test" hasPassword ownerName="Yumi" owner />);
    expect(screen.getByRole("button", { name: /Seu nome/ })).toBeInTheDocument();
    expect(screen.getByText("yumi@lua.test")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Trocar senha" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Exportar meus dados/ })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sair da conta" })).toBeInTheDocument();
    expect(container.querySelector('input[type="email"], [name="email"]')).toBeNull();
  });

  it("demais papéis: só a senha e Sair; sem senha o botão é Criar", () => {
    render(<ProfileRows email="bruna@lua.test" hasPassword={false} ownerName="Bruna" owner={false} />);
    expect(screen.queryByRole("button", { name: /Seu nome|Exportar/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Criar senha" })).toBeInTheDocument();
  });

  it("Seu nome abre a folha com o campo", () => {
    render(<ProfileRows email="yumi@lua.test" hasPassword ownerName="Yumi" owner />);
    fireEvent.click(screen.getByRole("button", { name: /Seu nome/ }));
    expect(screen.getByRole("textbox", { name: "Seu nome" })).toHaveValue("Yumi");
  });
});
