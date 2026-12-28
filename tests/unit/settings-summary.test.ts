import { describe, expect, it } from "vitest";
import { type SettingsFacts, settingsGroups } from "@/features/settings/summary";

const open = { opens: "09:00", closes: "18:00" };
const facts: SettingsFacts = {
  whatsapp: "open",
  google: true,
  iphone: false,
  locationOn: false,
  week: [null, open, open, open, open, open, null],
  reminders: { first: true, hours: 24, secondHours: null },
  wallet: { depositPct: 30, cancelNoticeHours: 24 },
  replies: 0,
  salon: { name: "Studio", street: null, number: null },
  online: { on: false, slug: "" },
  plan: null,
};

const sections = (groups: ReturnType<typeof settingsGroups>) => groups.flatMap((g) => g.lines.map((l) => l.section));

describe("resumo de Ajustes (só configurar; Equipe mora em /equipe)", () => {
  it("dona: Conexões, Atendimento e Conta, sem equipe nem recursos", () => {
    const groups = settingsGroups(facts, "owner");
    expect(groups.map((g) => g.title)).toEqual(["Conexões", "Atendimento", "Conta"]);
    expect(groups.map((g) => g.aba)).toEqual(["conexoes", "atendimento", "conta"]);
    expect(groups.map((g) => g.lines.map((l) => l.section))).toEqual([
      ["whatsapp", "calendarios", "notificacoes"],
      ["mensagens", "expediente", "agendamento", "pagamentos"],
      ["estabelecimento", "suporte"],
    ]);
    expect(sections(groups)).not.toContain("equipe");
    expect(sections(groups)).not.toContain("recursos");
  });
  it("profissional não vê as linhas das telas que não abre", () => {
    expect(sections(settingsGroups(facts, "professional"))).toEqual([
      "calendarios",
      "notificacoes",
      "expediente",
      "suporte",
    ]);
  });
  it("resumos das linhas", () => {
    const lines = settingsGroups({ ...facts, replies: 2 }, "owner").flatMap((g) => g.lines);
    const line = (s: string) => lines.find((l) => l.section === s)!;
    expect(line("expediente").status).toBe("Seg a Sex");
    expect(line("mensagens").status).toBe("1º aviso 24h antes");
    expect(line("pagamentos").status).toBe("Sinal 30% · crédito com 24h de antecedência");
    expect(line("suporte")).toMatchObject({ status: "Novidade no seu chamado", todo: "2 novas" });
  });
});

describe("linha Estabelecimento", () => {
  const line = (salon: SettingsFacts["salon"]) =>
    settingsGroups({ ...facts, salon }, "owner").flatMap((g) => g.lines).find((l) => l.section === "estabelecimento")!.status;
  it("nome com o endereço, ou dizendo que falta", () => {
    expect(line({ name: "Studio", street: "Rua A", number: "10" })).toBe("Studio · Rua A, 10");
    expect(line({ name: "Studio", street: null, number: null })).toBe("Studio · sem endereço");
  });
  it("gerente não vê", () => {
    expect(sections(settingsGroups(facts, "admin"))).not.toContain("estabelecimento");
  });
});

describe("Conta junta Plano e Ajuda", () => {
  it("no mesmo grupo, com a cobrança recusada escrita por extenso", () => {
    const plan = { state: "past_due", planId: null } as SettingsFacts["plan"];
    const conta = settingsGroups({ ...facts, plan }, "owner").find((g) => g.aba === "conta")!;
    expect(conta.lines.map((l) => l.section)).toEqual(["estabelecimento", "plano", "suporte"]);
    expect(conta.lines[1]!.todo).toBe("Cobrança recusada");
  });
});

describe("linha Plano no app do iPhone", () => {
  const plan = { state: "trial", planId: null, trialEndsAt: "2027-01-07T12:00:00.000Z" } as SettingsFacts["plan"];
  const status = (iosStore: boolean) =>
    settingsGroups({ ...facts, plan, iosStore }, "owner")
      .flatMap((g) => g.lines)
      .find((l) => l.section === "plano")?.status;

  it("sem 'grátis até'; no navegador continua como hoje", () => {
    expect(status(true)).toBe("Em teste até 07/01");
    expect(status(false)).toBe("Teste grátis até 07/01");
  });
});
