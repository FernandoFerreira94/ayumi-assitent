import { describe, expect, it } from "vitest";
import { NAV_GROUPS, NAV_ITEMS, isNavActive } from "@/components/nav/nav-items";

describe("isNavActive", () => {
  it.each([
    ["/agenda", "/agenda", true],
    ["/clientes/123", "/clientes", true],
    ["/clientes-antigos", "/clientes", false],
    ["/vagas", "/agenda", false],
  ])("%s em %s → %s", (pathname, href, expected) => {
    expect(isNavActive(pathname, href)).toBe(expected);
  });
});

describe("NAV_ITEMS", () => {
  it("tem as 12 telas na ordem das categorias", () => {
    expect(NAV_ITEMS.map((i) => i.label)).toEqual([
      "Painel",
      "Pendências",
      "Calendário",
      "Agendamentos",
      "Vagas",
      "Clientes",
      "Serviços",
      "Produtos",
      "Planos",
      "Financeiro",
      "Pagamentos",
      "Ajustes",
    ]);
  });

  it("cada tela está numa categoria e os itens de uma categoria ficam juntos", () => {
    const ids = NAV_GROUPS.map((g) => g.id);
    const order = NAV_ITEMS.map((i) => ids.indexOf(i.group));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(NAV_GROUPS.map((g) => g.label)).toEqual(["Início", "Agenda", "Gestão", "Conta"]);
  });
});
