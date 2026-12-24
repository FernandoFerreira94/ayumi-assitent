// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const path = vi.hoisted(() => ({ value: "/admin" }));
vi.mock("next/navigation", () => ({ usePathname: () => path.value }));
vi.mock("@/components/nav/SideNavSignOut", () => ({ SideNavSignOut: () => null }));

import { AdminBlock, AdminCount } from "@/features/admin/ui/AdminBlock";
import { AdminNav } from "@/features/admin/ui/AdminNav";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("AdminBlock", () => {
  it("é uma região com o nome do título e mostra dica, contagem e rodapé", () => {
    render(
      <AdminBlock id="chamados" title="Chamados" icon="chat" tint="green" hint="Dica" aside={<AdminCount n={3} />} footer="Rodapé">
        <p>Corpo</p>
      </AdminBlock>,
    );
    const block = screen.getByRole("region", { name: "Chamados" });
    expect(block).toHaveAttribute("id", "chamados");
    expect(within(block).getByRole("heading", { level: 2, name: "Chamados" })).toBeInTheDocument();
    for (const t of ["Dica", "3", "Corpo", "Rodapé"]) expect(within(block).getByText(t)).toBeInTheDocument();
  });

  it("sem dica, contagem e rodapé sobram só o cabeçalho e o corpo", () => {
    render(
      <AdminBlock id="x" title="Só título" icon="chat" tint="green">
        <p>Corpo</p>
      </AdminBlock>,
    );
    expect(screen.getByRole("region", { name: "Só título" }).children).toHaveLength(2);
  });
});

describe("menu do painel no celular", () => {
  it("rola a faixa até a tela aberta sem mexer na página", () => {
    path.value = "/admin/seguranca";
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    vi.spyOn(HTMLElement.prototype, "offsetLeft", "get").mockReturnValue(900);
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(300);
    render(<AdminNav />);
    const strip = screen.getAllByRole("link", { name: "Segurança" }).at(-1)!.parentElement!;
    expect(strip.scrollLeft).toBe(800);
    expect(into).not.toHaveBeenCalled();
    expect(within(strip).queryByRole("link", { name: "Voltar ao Painel" })).toBeNull();
  });
});
