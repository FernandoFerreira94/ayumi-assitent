import { describe, expect, it } from "vitest";
import { canEditOwnHours, canEditServices, canOpenPath, canOpenYearView, canEditSalon, canOpenPlans, canSeeDayMoney, canSeeMoney, canSkipReturn, managerRows } from "@/features/team/access";
import { withQuery } from "@/lib/query";

describe("telas por papel", () => {
  it("dona abre tudo", () => {
    for (const p of ["/financeiro", "/ajustes/whatsapp", "/equipe", "/servicos", "/planos", "/agendamentos", "/vagas", "/recursos", "/gestao"])
      expect(canOpenPath("owner", p)).toBe(true);
  });
  it("gerente não abre dinheiro nem ajustes do salão", () => {
    for (const p of ["/financeiro", "/planos", "/ajustes/whatsapp", "/ajustes/mensagens", "/ajustes/pagamentos", "/recursos", "/financeiro/despesas"])
      expect(canOpenPath("admin", p), p).toBe(false);
  });
  it("gerente abre agendamentos, serviços, vagas, equipe e expediente", () => {
    for (const p of ["/agendamentos", "/servicos", "/vagas", "/equipe", "/ajustes/expediente", "/agenda", "/clientes", "/ajustes"])
      expect(canOpenPath("admin", p), p).toBe(true);
  });
  it("Planos: dona sempre, profissional só com a chave do contrato, gerente nunca", () => {
    expect(canOpenPlans("owner", false)).toBe(true);
    expect(canOpenPlans("professional", true)).toBe(true);
    expect(canOpenPlans("professional", false)).toBe(false);
    expect(canOpenPlans("admin", true)).toBe(false);
  });
  it("Equipe, Recursos e Gestão nas rotas novas (segmento 2A)", () => {
    expect(canOpenPath("professional", "/equipe")).toBe(false);
    expect(canOpenPath("professional", "/recursos")).toBe(false);
    expect(canOpenPath("professional", "/gestao")).toBe(false);
    expect(canOpenPath("admin", "/recursos")).toBe(false);
    expect(canOpenPath("admin", "/equipe")).toBe(true);
    expect(canOpenPath("owner", "/gestao")).toBe(true);
  });
  it("dinheiro do salão (caixas do Painel, receita por serviço): só a dona", () => {
    expect(canSeeMoney("owner")).toBe(true);
    expect(canSeeMoney("admin")).toBe(false);
    expect(canSeeMoney("professional")).toBe(false);
  });
  it("profissional não abre financeiro, WhatsApp, mensagens, pagamentos nem equipe", () => {
    for (const p of ["/financeiro", "/financeiro?m=2030-01", "/ajustes/whatsapp", "/ajustes/mensagens", "/ajustes/pagamentos", "/equipe", "/recursos", "/gestao", "/agendamentos", "/servicos"])
      expect(canOpenPath("professional", p.split("?")[0]!)).toBe(false);
  });
  it("profissional abre agenda, calendário, clientes, calendários, notificações e expediente", () => {
    for (const p of ["/agenda", "/calendario", "/clientes/1", "/ajustes", "/ajustes/calendarios", "/ajustes/notificacoes", "/ajustes/expediente"])
      expect(canOpenPath("professional", p)).toBe(true);
  });
  it("ganhos do dia no Painel: dona (salão) e profissional (os dela); gerente não vê", () => {
    expect(canSeeDayMoney("owner")).toBe(true);
    expect(canSeeDayMoney("professional")).toBe(true);
    expect(canSeeDayMoney("admin")).toBe(false);
  });
  it("controles do salão (iCloud, perfil do salão, contatos do Google, localização): só a dona", () => {
    expect(canEditSalon("owner")).toBe(true);
    expect(canEditSalon("admin")).toBe(false);
    expect(canEditSalon("professional")).toBe(false);
  });
  it("pular retorno (\"Não precisa\"): só a dona, igual a finance.salon", () => {
    expect(canSkipReturn("owner")).toBe(true);
    expect(canSkipReturn("admin")).toBe(false);
    expect(canSkipReturn("professional")).toBe(false);
  });
  it("visão de ano do Calendário: só dona e gerente", () => {
    expect(canOpenYearView("owner")).toBe(true);
    expect(canOpenYearView("admin")).toBe(true);
    expect(canOpenYearView("professional")).toBe(false);
  });
  it("serviços: só dona e gerente editam", () => {
    expect(canEditServices("owner")).toBe(true);
    expect(canEditServices("admin")).toBe(true);
    expect(canEditServices("professional")).toBe(false);
  });
});

describe("managerRows (M1 da revisão de UI)", () => {
  it("gerentes e recepção sem agenda: só nome e papel, nunca o id do login", () => {
    const rows = managerRows([
      { userId: "u-dona", role: "owner", professionalId: "p1", name: "Fernanda" },
      { userId: "u-luana", role: "admin", professionalId: null, name: "Luana" },
      { userId: "u-sem-nome", role: "admin", professionalId: null, name: null },
      { userId: "u-bia", role: "admin", professionalId: "p2", name: "Bia" },
      { userId: "u-ju", role: "reception", professionalId: null, name: "Júlia" },
      { userId: "u-re", role: "reception", professionalId: null, name: null },
    ]);
    expect(rows).toEqual([
      { name: "Luana", role: "admin" },
      { name: "Gerente", role: "admin" },
      { name: "Júlia", role: "reception" },
      { name: "Recepção", role: "reception" },
    ]);
    expect(JSON.stringify(rows)).not.toMatch(/u-/);
  });
});

describe("links antigos de Ajustes > Equipe e Recursos (withQuery)", () => {
  it("leva para a rota nova mantendo a query", () => {
    expect(withQuery("/equipe", {})).toBe("/equipe");
    expect(withQuery("/equipe", { p: "abc", aba: undefined })).toBe("/equipe?p=abc");
    expect(withQuery("/recursos", { a: ["1", "2"], b: "x y" })).toBe("/recursos?a=1&a=2&b=x+y");
  });
});

describe("Meus serviços", () => {
  it("só a profissional abre", () => {
    expect(canOpenPath("professional", "/meus-servicos")).toBe(true);
    expect(canOpenPath("owner", "/meus-servicos")).toBe(false);
    expect(canOpenPath("admin", "/meus-servicos")).toBe(false);
    expect(canOpenPath("reception", "/meus-servicos")).toBe(false);
  });
});

describe("Vagas da profissional", () => {
  it("abre (a tela mostra só as dela)", () => {
    expect(canOpenPath("professional", "/vagas")).toBe(true);
  });
});

describe("telas da recepção", () => {
  it("não abre dinheiro, ajustes do salão, equipe, recursos nem gestão", () => {
    for (const p of ["/financeiro", "/planos", "/pagamentos", "/ajustes/pagamentos", "/ajustes/whatsapp", "/ajustes/mensagens", "/equipe", "/recursos", "/gestao"])
      expect(canOpenPath("reception", p), p).toBe(false);
  });
  it("abre vagas, calendário, agendamentos, clientes e serviços", () => {
    for (const p of ["/vagas", "/calendario", "/agendamentos", "/clientes", "/servicos"])
      expect(canOpenPath("reception", p), p).toBe(true);
  });
  it("não vê nenhum valor do salão nem edita serviços", () => {
    expect(canSeeMoney("reception")).toBe(false);
    expect(canSeeDayMoney("reception")).toBe(false);
    expect(canEditServices("reception")).toBe(false);
    expect(canEditSalon("reception")).toBe(false);
  });
});

describe("Meus números", () => {
  it("é só da profissional", () => {
    expect(canOpenPath("professional", "/meus-numeros")).toBe(true);
    for (const r of ["owner", "admin", "reception"] as const) expect(canOpenPath(r, "/meus-numeros")).toBe(false);
  });
});

describe("canEditOwnHours", () => {
  it("só a CLT não edita o próprio expediente", () => {
    expect(canEditOwnHours("professional", "employee")).toBe(false);
    expect(canEditOwnHours("professional", "partner")).toBe(true);
    expect(canEditOwnHours("professional", "rent")).toBe(true);
    expect(canEditOwnHours("owner", "employee")).toBe(true);
    expect(canEditOwnHours("owner", null)).toBe(true);
  });
});
