// tests/unit/side-nav.test.tsx
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const { openNewAppointment } = vi.hoisted(() => ({ openNewAppointment: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => "/clientes/42" }));
vi.mock("@/features/appointments/QuickBook", () => ({ openNewAppointment }));

import { SideNav } from "@/components/nav/SideNav";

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
    // topo (mascote, leva ao Painel) + 12 telas (sem Gestão: 1 profissional ativa)
    expect(within(nav).getByRole("link", { name: /Bubbly, início/ })).toHaveAttribute("href", "/agenda");
    expect(within(nav).getAllByRole("link")).toHaveLength(13);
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
    expect(within(nav).getByRole("link", { name: "Recursos, só Admin" })).toHaveAttribute("href", "/recursos");
    expect(within(nav).getByRole("link", { name: "Financeiro, só Admin" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Planos, só Admin" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Equipe" })).toHaveAttribute("href", "/equipe");
  });

  it("profissional: grupo Meu trabalho com Meus números", () => {
    render(<SideNav role="professional" studioName={null} pendencias={0} activePros={3} />);
    const nav = screen.getByRole("navigation", { name: "Navegação principal" });
    expect(within(nav).getByText("Meu trabalho")).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Meus números" })).toHaveAttribute("href", "/meus-numeros");
    expect(within(nav).queryByRole("link", { name: "Gestão" })).not.toBeInTheDocument();
  });
});
