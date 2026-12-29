// tests/unit/side-nav.test.tsx
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { openNewAppointment } = vi.hoisted(() => ({ openNewAppointment: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/clientes/42" }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment }));
// Push deste aparelho ligado: a notificação não entra na conta das conexões desligadas
vi.mock("@/features/push/use-push-state", () => ({ usePushState: () => "on" }));

import { SideNav } from "@/components/nav/SideNav";
import { setGlass } from "@/features/glass/useGlass";

describe("SideNav", () => {
  it("lista as telas da dona de salão solo, marca a atual e mostra a contagem de pendências", () => {
    render(<SideNav studioName="Estúdio Lua" pendencias={3} />);
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(within(nav).getByRole("link", { name: "Clientes" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Painel" })).not.toHaveAttribute("aria-current");
    expect(within(nav).getByRole("link", { name: "Pendências 3" })).toHaveAttribute("href", "/pendencias");
    // Perfil virou botão que abre o menu do avatar (SideNavProfile)
    expect(within(nav).getByRole("button", { name: /Estúdio Lua.*Perfil e conta/ })).toHaveAttribute(
      "aria-haspopup",
      "dialog",
    );
    // topo (mascote, leva ao Painel) + 14 telas (sem Gestão: 1 profissional ativa; Meu plano entrou na Conta)
    expect(within(nav).getByRole("link", { name: /Bubbly, início/ })).toHaveAttribute("href", "/agenda");
    expect(within(nav).getAllByRole("link")).toHaveLength(15);
    expect(within(nav).queryByRole("link", { name: "Gestão" })).not.toBeInTheDocument();
    expect(within(nav).queryByText("Admin")).not.toBeInTheDocument();
  });

  it("mostra o nome de quem está logado embaixo de bubbly; sem nome, nada", () => {
    const { unmount } = render(<SideNav studioName="Estúdio Lua" userName="Yumi Tanaka" pendencias={0} />);
    expect(screen.getByText("Yumi Tanaka", { selector: ".sidenav-person" })).toBeInTheDocument();
    unmount();
    const { container } = render(<SideNav studioName="Estúdio Lua" userName="  " pendencias={0} />);
    expect(container.querySelector(".sidenav-person")).toBeNull();
  });

  it("Novo agendamento abre a folha global", () => {
    render(<SideNav studioName={null} pendencias={0} />);
    fireEvent.click(screen.getByRole("button", { name: "Novo agendamento" }));
    expect(openNewAppointment).toHaveBeenCalledOnce();
    expect(screen.getByRole("link", { name: "Pendências" })).toBeInTheDocument();
  });

  it("atalho do Admin só para quem o servidor marcou como admin", () => {
    const { unmount } = render(<SideNav studioName={null} pendencias={0} />);
    expect(screen.queryByRole("link", { name: "Admin" })).not.toBeInTheDocument();
    unmount();
    render(<SideNav studioName={null} pendencias={0} isAdmin />);
    expect(screen.getByRole("link", { name: "Admin" })).toHaveAttribute("href", "/admin");
  });

  it("salão com equipe: Gestão aparece e as telas só da dona levam o selo Admin", () => {
    render(<SideNav studioName={null} pendencias={0} activePros={3} />);
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(within(nav).getByRole("link", { name: "Gestão" })).toHaveAttribute("href", "/gestao");
    expect(within(nav).getByRole("link", { name: "Pacotes, só Admin" })).toHaveAttribute("href", "/planos");
    expect(within(nav).getByRole("link", { name: "Financeiro, só Admin" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Pacotes, só Admin" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Equipe" })).toHaveAttribute("href", "/equipe");
  });

  it("profissional: grupo Meu trabalho com Meus números", () => {
    render(<SideNav role="professional" studioName={null} pendencias={0} activePros={3} />);
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(within(nav).getByText("Meu trabalho")).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Meus números" })).toHaveAttribute("href", "/meus-numeros");
    expect(within(nav).queryByRole("link", { name: "Gestão" })).not.toBeInTheDocument();
  });

  it("botão Conexões: contador só com algo desligado, cartão com Ajustes e 4 ícones", () => {
    const { unmount } = render(<SideNav studioName={null} pendencias={0} whatsapp="open" calendar locationOn />);
    // Tudo ligado: sem contador
    expect(screen.queryByText(/desligada/)).not.toBeInTheDocument();
    unmount();
    const { container } = render(<SideNav studioName={null} pendencias={0} whatsapp="other" calendar={false} locationOn />);
    const btn = screen.getByRole("button", { name: /^Conexões/ });
    expect(btn).toHaveAttribute("aria-haspopup", "dialog");
    // Só o WhatsApp é obrigatório aqui: o calendário aparece com ✕ no cartão, sem contar
    expect(within(btn).getByText("1", { exact: false })).toBeInTheDocument();
    const card = container.querySelector<HTMLElement>("dialog.conn-menu")!;
    expect(within(card).getByRole("link", { name: /^Conexões/, hidden: true })).toHaveAttribute("href", "/ajustes");
    expect(within(card).getByRole("link", { name: "WhatsApp, desligado", hidden: true })).toBeInTheDocument();
    expect(within(card).getByText("WhatsApp desligado")).toBeInTheDocument();
  });

  it("recolher o menu troca o rótulo, marca o estado e grava o cookie", () => {
    render(<SideNav studioName={null} pendencias={0} />);
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    const toggle = within(nav).getByRole("button", { name: "Recolher menu lateral" });
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(nav).not.toHaveAttribute("data-collapsed");
    fireEvent.click(toggle);
    expect(nav).toHaveAttribute("data-collapsed", "true");
    expect(within(nav).getByRole("button", { name: "Expandir menu lateral" })).toHaveAttribute("aria-expanded", "false");
    expect(document.cookie).toContain("bubbly-sidenav=collapsed");
    fireEvent.click(within(nav).getByRole("button", { name: "Expandir menu lateral" }));
    expect(nav).not.toHaveAttribute("data-collapsed");
    expect(document.cookie).toContain("bubbly-sidenav=open");
  });

  it("menu já recolhido vindo do servidor", () => {
    render(<SideNav studioName={null} pendencias={0} collapsed />);
    expect(screen.getByRole("navigation", { name: "Navegação principal" })).toHaveAttribute("data-collapsed", "true");
  });
});

describe("SideNav em vidro", () => {
  beforeEach(() => setGlass(true));
  afterEach(() => setGlass(false));

  it("mesmas telas e nomes, com a marca da gota só na tela atual", () => {
    const { container } = render(<SideNav studioName="Estúdio Lua" pendencias={3} />);
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(nav).toHaveClass("sidenav-vidro");
    expect(within(nav).getAllByRole("link")).toHaveLength(15);
    expect(within(nav).getByRole("link", { name: "Pendências 3" })).toHaveAttribute("href", "/pendencias");
    const marcas = container.querySelectorAll("[data-glass-highlight]");
    expect(marcas).toHaveLength(1);
    expect(marcas[0].closest("a")).toHaveAttribute("aria-current", "page");
    // A pílula do tema atual sai: quem mostra a tela é a gota
    expect(container.querySelector(".sidenav-indicator")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Novo agendamento" }));
    expect(openNewAppointment).toHaveBeenCalled();
  });

  it("sem a chave, nada do vidro entra no menu", () => {
    setGlass(false);
    const { container } = render(<SideNav studioName={null} pendencias={0} collapsed />);
    expect(container.querySelector("[data-glass-host], [data-glass-highlight], [data-fino], .sidenav-vidro")).toBeNull();
    expect(container.querySelector(".sidenav-indicator")).not.toBeNull();
  });
});
