// tests/unit/app-menu.test.tsx
import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/agenda",
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }),
}));
vi.mock("@/components/brand/Mascot", () => ({ Mascot: () => null }));
vi.mock("@/components/nav/SignOutButton", () => ({ SignOutButton: () => null }));

import { AppMenu } from "@/components/nav/AppMenu";
import { setGlass } from "@/features/glass/useGlass";

const base = { userName: "Yumi", studioName: "Estúdio", whatsapp: "open" as const, pendencias: 0, version: "1.0.0" };

describe("AppMenu", () => {
  it("não mostra o Admin para quem não é admin", () => {
    render(<AppMenu {...base} />);
    expect(screen.getByRole("link", { name: "Ajustes", hidden: true })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Admin", hidden: true })).not.toBeInTheDocument();
  });

  it("mostra o Admin para o dono", () => {
    render(<AppMenu {...base} isAdmin />);
    expect(screen.getByRole("link", { name: "Admin", hidden: true })).toHaveAttribute("href", "/admin");
  });
});

describe("AppMenu: grupos por intenção", () => {
  it("dona com equipe: títulos dos grupos, Gestão e selo Admin nas telas só dela", () => {
    render(<AppMenu {...base} activePros={3} />);
    for (const g of ["Início", "Agenda", "Gestão", "Conta"]) {
      expect(screen.getByText(g, { selector: "p" })).toBeInTheDocument();
    }
    expect(screen.getByRole("link", { name: "Gestão", hidden: true })).toHaveAttribute("href", "/gestao");
    expect(screen.getByRole("link", { name: "Pacotes, só Admin", hidden: true })).toHaveAttribute("href", "/planos");
    expect(screen.getByRole("link", { name: "Equipe", hidden: true })).toHaveAttribute("href", "/equipe");
  });

  it("selo Admin legível: 11px e tokens wait/wait-bg (contraste 5,2:1, AA)", () => {
    render(<AppMenu {...base} activePros={3} />);
    const selos = screen.getAllByText("Admin", { selector: "span[aria-hidden]" }).map((s) => s.parentElement!);
    expect(selos.length).toBeGreaterThan(0);
    for (const selo of selos) {
      expect(selo.className).toContain("text-[11px]");
      expect(selo.className).not.toContain("text-[10px]");
      expect(selo.className).toContain("bg-wait-bg");
      expect(selo.className).toContain("text-wait");
    }
  });

  it("dona sozinha: sem Gestão e sem selo", () => {
    render(<AppMenu {...base} activePros={1} />);
    expect(screen.queryByRole("link", { name: "Gestão", hidden: true })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Pacotes", hidden: true })).toBeInTheDocument();
  });

  it("profissional: Meu trabalho com Meus números e Clientes", () => {
    render(<AppMenu {...base} role="professional" activePros={3} />);
    expect(screen.getByText("Meu trabalho", { selector: "p" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Meus números", hidden: true })).toHaveAttribute("href", "/meus-numeros");
    expect(screen.queryByRole("link", { name: "Financeiro", hidden: true })).not.toBeInTheDocument();
  });
});

describe("AppMenu: ponto de atenção", () => {
  it("WhatsApp desconectado marca o avatar e Ajustes", () => {
    render(<AppMenu {...base} whatsapp="other" />);
    expect(screen.getByRole("button", { name: "Abrir menu, uma conexão pede atenção" })).toBeInTheDocument();
    expect(screen.getByTestId("menu-alerta")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /^Ajustes, uma conexão pede atenção$/, hidden: true })).toHaveAttribute(
      "href",
      "/ajustes",
    );
  });

  it("tudo conectado: sem ponto", () => {
    render(<AppMenu {...base} />);
    expect(screen.queryByTestId("menu-alerta")).not.toBeInTheDocument();
  });
});

describe("AppMenu: selo de menu", () => {
  it("mostra o selo de menu no avatar", () => {
    render(<AppMenu {...base} />);
    expect(screen.getByTestId("menu-selo")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Abrir menu" })).toBeInTheDocument();
  });
});

describe("AppMenu em vidro", () => {
  afterEach(() => setGlass(false));

  it("os cards são todos a mesma peça e guardam nomes, destino e tela atual", () => {
    setGlass(true);
    const { container } = render(<AppMenu {...base} activePros={3} pendencias={12} />);
    const cards = [...container.querySelectorAll("ul.grid-cols-3 > li > a")];
    expect(cards.length).toBeGreaterThan(10);
    expect(cards.every((c) => c.className === "menu-card")).toBe(true);
    expect(screen.getByRole("link", { name: "Painel", hidden: true })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: /Pendências.*9\+/, hidden: true })).toHaveAttribute("href", "/pendencias");
    // Fechado, o menu não desenha vidro
    expect(container.querySelector("dialog li canvas")).toBeNull();
  });
});

describe("AppMenu: ajuda", () => {
  it.each(["owner", "professional", "admin", "reception"] as const)("%s acha Ajuda e suporte no menu do celular", (role) => {
    render(<AppMenu {...base} role={role} />);
    expect(screen.getByRole("link", { name: "Ajuda e suporte", hidden: true })).toHaveAttribute("href", "/ajustes/suporte");
  });
});
