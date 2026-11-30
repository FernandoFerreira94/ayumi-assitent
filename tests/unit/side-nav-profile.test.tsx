// tests/unit/side-nav-profile.test.tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/auth-client", () => ({ authClient: { signOut: vi.fn() } }));

import { SideNavProfile } from "@/components/nav/SideNavProfile";

beforeAll(() => {
  // jsdom não tem showModal/close no <dialog>
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.removeAttribute("open");
  };
});

const base = { userName: "Yumi Tanaka", studioName: "Estúdio Lua", userEmail: "yumi@lua.test", version: "1.0.0" };

describe("SideNavProfile", () => {
  it("avatar abre o cartão com perfil, suporte, atalhos, privacidade e sair", () => {
    const { container } = render(<SideNavProfile {...base} whatsapp="open" supportUnread={2} />);
    const menu = container.querySelector("dialog.profile-menu")!;
    expect(menu).toHaveAttribute("aria-label", "Perfil e conta");
    expect(menu).not.toHaveAttribute("open");
    fireEvent.click(screen.getByRole("button", { name: /Estúdio Lua.*Perfil e conta/ }));
    expect(menu).toHaveAttribute("open");

    expect(screen.getByText("YT", { selector: ".profile-menu-avatar" })).toBeInTheDocument();
    expect(screen.getByText("yumi@lua.test")).toBeInTheDocument();
    expect(screen.getByText("WhatsApp conectado")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Meu perfil/ })).toHaveAttribute("href", "/perfil");
    const suporte = screen.getByRole("link", { name: /Ajuda e suporte/ });
    expect(suporte).toHaveAttribute("href", "/ajustes/suporte");
    expect(suporte).toHaveTextContent(/2\s*respostas novas/);
    expect(screen.getByRole("link", { name: /Privacidade e termos/ })).toHaveAttribute("target", "_blank");
    expect(screen.getByText("Bubbly 1.0.0")).toBeInTheDocument();
  });

  it("Sair da conta fecha o cartão e pede confirmação", () => {
    const { container } = render(<SideNavProfile {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Perfil e conta/ }));
    fireEvent.click(screen.getByRole("button", { name: /Sair da conta/ }));
    expect(container.querySelector("dialog.profile-menu")).not.toHaveAttribute("open");
    expect(screen.getByRole("dialog", { name: "Sair da conta?" })).toHaveAttribute("open");
  });

  it("Atalhos do teclado abre a lista", () => {
    render(<SideNavProfile {...base} />);
    fireEvent.click(screen.getByRole("button", { name: /Perfil e conta/ }));
    fireEvent.click(screen.getByRole("button", { name: /Atalhos do teclado/ }));
    expect(screen.getByRole("dialog", { name: "Atalhos do teclado" })).toHaveAttribute("open");
    expect(screen.getByText("Novo agendamento")).toBeInTheDocument();
  });

  it("WhatsApp caiu: atalho para reconectar", () => {
    render(<SideNavProfile {...base} whatsapp="other" />);
    expect(screen.getByRole("link", { name: /WhatsApp caiu/, hidden: true })).toHaveAttribute(
      "href",
      "/ajustes/whatsapp",
    );
  });
});
