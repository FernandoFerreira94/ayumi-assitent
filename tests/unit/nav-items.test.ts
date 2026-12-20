import { describe, expect, it } from "vitest";
import { NAV_GROUPS, NAV_ITEMS, isNavActive, navFor } from "@/components/nav/nav-items";

describe("isNavActive", () => {
  it.each([
    ["/agenda", "/agenda", true],
    ["/clientes/123", "/clientes", true],
    ["/clientes-antigos", "/clientes", false],
    ["/vagas", "/agenda", false],
    ["/ajustes/plano", "/ajustes/plano", true],
    // Meu plano tem item próprio no menu: dentro dele, Ajustes não acende junto
    ["/ajustes/plano", "/ajustes", false],
    ["/ajustes/whatsapp", "/ajustes", true],
  ])("%s em %s → %s", (pathname, href, expected) => {
    expect(isNavActive(pathname, href)).toBe(expected);
  });
});

describe("NAV_ITEMS", () => {
  it("cada tela está numa categoria e os itens de uma categoria ficam juntos", () => {
    const ids = NAV_GROUPS.map((g) => g.id);
    const order = NAV_ITEMS.map((i) => ids.indexOf(i.group));
    expect(order).not.toContain(-1);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(NAV_GROUPS.map((g) => g.label)).toEqual(["Início", "Agenda", "Gestão", "Conta"]);
  });
});

/** Grupos como "Rótulo[Item,Item]" para comparar a ordem inteira de uma vez (prancha gestão v2, tela 1). */
const shape = (groups: ReturnType<typeof navFor>) => groups.map((g) => `${g.label}[${g.items.map((i) => i.label)}]`);
const admins = (groups: ReturnType<typeof navFor>) =>
  groups.flatMap((g) => g.items.filter((i) => i.admin).map((i) => i.label));

describe("navFor", () => {
  it("dona com 3 ativas: Pacotes em Gestão depois de Serviços, Meu plano na Conta e selo Admin nas telas só dela", () => {
    const groups = navFor("owner", 3);
    expect(shape(groups)).toEqual([
      "Início[Painel,Pendências]",
      "Agenda[Calendário,Agendamentos,Vagas]",
      "Gestão[Gestão,Equipe,Recursos,Clientes,Serviços,Pacotes,Produtos,Financeiro,Pagamentos]",
      "Conta[Ajustes,Meu plano]",
    ]);
    expect(admins(groups)).toEqual(["Recursos", "Pacotes", "Financeiro", "Pagamentos", "Meu plano"]);
  });

  it("dona com 1 ativa: sem o item Gestão, Equipe continua e nenhum selo Admin", () => {
    const groups = navFor("owner", 1);
    expect(shape(groups)).toEqual([
      "Início[Painel,Pendências]",
      "Agenda[Calendário,Agendamentos,Vagas]",
      "Gestão[Equipe,Recursos,Clientes,Serviços,Pacotes,Produtos,Financeiro,Pagamentos]",
      "Conta[Ajustes,Meu plano]",
    ]);
    expect(admins(groups)).toEqual([]);
  });

  it("dona que desativa a 2ª (1 ativa): Gestão e o selo somem, igual ao salão de 1", () => {
    // Com 2 ativas ainda é equipe; a contagem vem das ativas de agora, não do plano do salão
    const antes = navFor("owner", 2);
    expect(antes.flatMap((g) => g.items.map((i) => i.href))).toContain("/gestao");
    expect(admins(antes)).toEqual(["Recursos", "Pacotes", "Financeiro", "Pagamentos", "Meu plano"]);
    const depois = navFor("owner", 1);
    expect(depois.flatMap((g) => g.items.map((i) => i.href))).not.toContain("/gestao");
    expect(admins(depois)).toEqual([]);
  });

  it("gerente com 3 ativas: sem Recursos, Pacotes, Financeiro, Pagamentos e Meu plano, sem selo", () => {
    const groups = navFor("admin", 3);
    expect(shape(groups)).toEqual([
      "Início[Painel,Pendências]",
      "Agenda[Calendário,Agendamentos,Vagas]",
      "Gestão[Gestão,Equipe,Clientes,Serviços,Produtos]",
      "Conta[Ajustes]",
    ]);
    expect(admins(groups)).toEqual([]);
  });

  it("profissional: grupo Meu trabalho com Meus números e Clientes; Agenda com Calendário e Vagas", () => {
    for (const activePros of [1, 3]) {
      const groups = navFor("professional", activePros);
      expect(shape(groups)).toEqual([
        "Início[Painel,Pendências]",
        "Agenda[Calendário,Vagas]",
        "Meu trabalho[Meus números,Meus serviços,Clientes]",
        "Conta[Ajustes]",
      ]);
      expect(admins(groups)).toEqual([]);
    }
  });

  it("recepção: balcão com Clientes e Meu caixa, sem Gestão, Financeiro, Equipe e Serviços", () => {
    expect(shape(navFor("reception", 3))).toEqual([
      "Início[Painel,Pendências]",
      "Agenda[Calendário,Agendamentos,Vagas]",
      "Balcão[Clientes,Meu caixa]",
      "Conta[Ajustes]",
    ]);
  });

  it("Meu caixa só aparece para a recepção", () => {
    for (const role of ["owner", "admin", "professional"] as const) {
      expect(navFor(role, 3).flatMap((g) => g.items.map((i) => i.href))).not.toContain("/meu-caixa");
    }
  });

  it("Meus números só aparece para a profissional", () => {
    for (const role of ["owner", "admin"] as const) {
      expect(navFor(role, 3).flatMap((g) => g.items.map((i) => i.href))).not.toContain("/meus-numeros");
    }
  });
});

describe("Planos da profissional", () => {
  const hrefs = (g: ReturnType<typeof navFor>) => g.flatMap((x) => x.items.map((i) => i.href));
  it("entra no menu só com a chave do contrato; a gerente segue sem", () => {
    expect(hrefs(navFor("professional", 2, true))).toContain("/planos");
    expect(hrefs(navFor("professional", 2))).not.toContain("/planos");
    expect(hrefs(navFor("admin", 2, true))).not.toContain("/planos");
  });
});
