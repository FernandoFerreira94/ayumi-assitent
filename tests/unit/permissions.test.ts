import { describe, expect, it } from "vitest";
import { ACTIONS, can, canAs, ownAgendaId, type Action, type Role } from "@/features/team/permissions";
import { ERROR_MESSAGES } from "@/lib/errors";

const ANA = "prof-ana";
const BIA = "prof-bia";

/** Ações que não dependem de qual profissional é o alvo. */
const SALAO: Action[] = ["services.manage", "clients.manage", "team.manage"];

describe("permissões por papel (can)", () => {
  it("dona (owner) pode tudo, inclusive plano/cobrança e excluir o salão", () => {
    for (const a of ACTIONS) expect(can("owner", a, { ownProfessionalId: ANA, targetProfessionalId: BIA })).toBe(true);
    expect(can("owner", "billing.manage", {})).toBe(true);
    expect(can("owner", "salon.delete", {})).toBe(true);
  });

  it("gerente (admin): equipe, agenda de todas, clientes e serviços; sem dinheiro nem ajustes do salão", () => {
    const allowed: Action[] = ["team.manage", "agenda.edit", "clients.manage", "services.manage", "finance.own", "calendar.own", "payment.register"];
    for (const a of ACTIONS)
      expect(can("admin", a,{ ownProfessionalId: null, targetProfessionalId: BIA }), a).toBe(allowed.includes(a));
    for (const a of ["finance.salon", "salon.settings", "team.terms", "salon.features", "billing.manage", "salon.delete"] as Action[])
      expect(can("admin", a, {}), a).toBe(false);
  });

  it("gerente edita a agenda de qualquer profissional e do salão todo", () => {
    for (const target of [ANA, BIA, null]) expect(can("admin", "agenda.edit", { ownProfessionalId: null, targetProfessionalId: target })).toBe(true);
  });

  it("vínculo/comissão e Recursos do salão: só a dona", () => {
    for (const a of ["team.terms", "salon.features"] as Action[]) {
      expect(can("owner", a, {})).toBe(true);
      expect(can("admin", a, {})).toBe(false);
      expect(can("professional", a, { ownProfessionalId: ANA, targetProfessionalId: ANA })).toBe(false);
    }
  });

  it("profissional: edita só a própria agenda", () => {
    const own = { ownProfessionalId: ANA, targetProfessionalId: ANA };
    expect(can("professional", "agenda.edit", own)).toBe(true);
    expect(can("professional", "agenda.edit", { ownProfessionalId: ANA, targetProfessionalId: BIA })).toBe(false);
  });

  it("profissional não edita bloqueio do salão todo (alvo null) nem sem alvo", () => {
    expect(can("professional", "agenda.edit", { ownProfessionalId: ANA, targetProfessionalId: null })).toBe(false);
    expect(can("professional", "agenda.edit", { ownProfessionalId: ANA })).toBe(false);
  });

  it("profissional sem vínculo a uma profissional não edita agenda nenhuma", () => {
    expect(can("professional", "agenda.edit", { ownProfessionalId: null, targetProfessionalId: null })).toBe(false);
    expect(can("professional", "agenda.edit", { ownProfessionalId: null, targetProfessionalId: ANA })).toBe(false);
  });

  it("profissional vê só o próprio faturamento, nunca o financeiro do salão", () => {
    expect(can("professional", "finance.own", { ownProfessionalId: ANA, targetProfessionalId: ANA })).toBe(true);
    expect(can("professional", "finance.own", { ownProfessionalId: ANA, targetProfessionalId: BIA })).toBe(false);
    expect(can("professional", "finance.salon", { ownProfessionalId: ANA })).toBe(false);
  });

  it("profissional edita clientes do salão, mas não serviços, ajustes, plano nem excluir salão", () => {
    const ctx = { ownProfessionalId: ANA };
    expect(can("professional", "clients.manage", ctx)).toBe(true);
    expect(can("professional", "services.manage", ctx)).toBe(false);
    expect(can("professional", "salon.settings", ctx)).toBe(false);
    expect(can("professional", "billing.manage", ctx)).toBe(false);
    expect(can("professional", "salon.delete", ctx)).toBe(false);
  });

  it("owner e admin não dependem do alvo nas ações que os dois têm", () => {
    for (const role of ["owner", "admin"] as Role[])
      for (const a of SALAO) expect(can(role, a, {}), `${role} ${a}`).toBe(true);
  });

  it("profissional gerencia só o próprio calendário; equipe é de dona e gerente", () => {
    expect(can("professional", "calendar.own", { ownProfessionalId: ANA, targetProfessionalId: ANA })).toBe(true);
    expect(can("professional", "calendar.own", { ownProfessionalId: ANA, targetProfessionalId: BIA })).toBe(false);
    expect(can("professional", "calendar.own", { ownProfessionalId: null, targetProfessionalId: ANA })).toBe(false);
    expect(can("professional", "team.manage", { ownProfessionalId: ANA })).toBe(false);
    expect(can("admin", "team.manage", {})).toBe(true);
    expect(can("owner", "team.manage", {})).toBe(true);
  });

  it("papel desconhecido não pode nada", () => {
    for (const a of ACTIONS)
      expect(can("staff" as Role, a, { ownProfessionalId: ANA, targetProfessionalId: ANA })).toBe(false);
  });
});

describe("atalhos para as actions", () => {
  it("canAs usa a profissional do próprio login como a própria", () => {
    expect(canAs({ role: "professional", professionalId: ANA }, "agenda.edit", ANA)).toBe(true);
    expect(canAs({ role: "professional", professionalId: ANA }, "agenda.edit", BIA)).toBe(false);
    expect(canAs({ role: "owner", professionalId: ANA }, "agenda.edit", BIA)).toBe(true);
    expect(canAs({ role: "admin", professionalId: null }, "services.manage")).toBe(true);
    expect(canAs({ role: "admin", professionalId: null }, "salon.settings")).toBe(false);
  });

  it("ownAgendaId só força a agenda da profissional; owner e admin seguem o padrão do salão", () => {
    expect(ownAgendaId({ role: "professional", professionalId: ANA })).toBe(ANA);
    expect(ownAgendaId({ role: "professional", professionalId: null })).toBeUndefined();
    expect(ownAgendaId({ role: "owner", professionalId: ANA })).toBeUndefined();
    expect(ownAgendaId({ role: "admin", professionalId: ANA })).toBeUndefined();
  });

  it("o erro de falta de permissão existe no catálogo", () => {
    expect(ERROR_MESSAGES.FORBIDDEN).toMatch(/permiss/i);
  });
});

describe("fechamento da equipe (payroll)", () => {
  it("payroll.manage é só da dona", () => {
    expect(can("owner", "payroll.manage")).toBe(true);
    expect(can("admin", "payroll.manage")).toBe(false);
    expect(can("professional", "payroll.manage")).toBe(false);
  });

  it("payroll.own: a profissional só vê o próprio; dona sempre; gerente nunca", () => {
    expect(can("owner", "payroll.own")).toBe(true);
    expect(can("admin", "payroll.own", { targetProfessionalId: ANA })).toBe(false);
    expect(can("professional", "payroll.own", { ownProfessionalId: ANA, targetProfessionalId: ANA })).toBe(true);
    expect(can("professional", "payroll.own", { ownProfessionalId: ANA, targetProfessionalId: BIA })).toBe(false);
    expect(can("professional", "payroll.own", { ownProfessionalId: null, targetProfessionalId: null })).toBe(false);
    expect(can("professional", "payroll.own", { ownProfessionalId: ANA })).toBe(false);
  });
});

describe("recepção", () => {
  it("só agenda (de qualquer profissional e do salão), clientes e registrar pagamento", () => {
    const allowed: Action[] = ["agenda.edit", "clients.manage", "payment.register"];
    for (const a of ACTIONS)
      expect(can("reception", a, { ownProfessionalId: null, targetProfessionalId: BIA }), a).toBe(allowed.includes(a));
    expect(can("reception", "agenda.edit", { ownProfessionalId: ANA, targetProfessionalId: null })).toBe(true);
  });

  it("registrar pagamento: dona e gerente em qualquer agenda; profissional só na própria", () => {
    expect(can("owner", "payment.register", {})).toBe(true);
    expect(can("admin", "payment.register", { ownProfessionalId: null, targetProfessionalId: BIA })).toBe(true);
    expect(can("professional", "payment.register", { ownProfessionalId: ANA, targetProfessionalId: ANA })).toBe(true);
    expect(can("professional", "payment.register", { ownProfessionalId: ANA, targetProfessionalId: BIA })).toBe(false);
  });
});
