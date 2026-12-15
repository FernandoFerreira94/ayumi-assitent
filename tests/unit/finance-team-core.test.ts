import { describe, expect, it } from "vitest";
import { buildTeamView, weekLabelsOf } from "@/features/finance/team/core";
import type { CommissionRow } from "@/features/team/commission";

const row = (id: string, name: string, over: Partial<CommissionRow> = {}): CommissionRow => ({
  professionalId: id,
  name,
  bond: "partner",
  services: 0,
  receivedCents: 0,
  heldCents: 0,
  professionalCents: 0,
  salonCents: 0,
  rentCents: 0,
  salaryCents: null,
  workedDays: 0,
  direction: "pay_professional",
  balanceCents: 0,
  ...over,
});

const bia = row("bia", "Bia", { services: 4, receivedCents: 712000, professionalCents: 284800, salonCents: 427200 });
const lu = row("lu", "Lu", { bond: "rent", services: 2, receivedCents: 376000, rentCents: 80000 });
const dona = row("dona", "Dona", { services: 1, receivedCents: 100000, professionalCents: 100000 });

const build = (over: Partial<Parameters<typeof buildTeamView>[0]> = {}) =>
  buildTeamView({
    ym: "2026-12",
    label: "dezembro",
    commissionEnabled: true,
    ownerProfessionalId: "dona",
    rows: [lu, dona, bia],
    prevRows: [],
    meta: new Map([["bia", { color: "rosa", active: true }]]),
    weekly: [],
    services: { all: [], byPro: new Map() },
    ...over,
  });
const pro = (v: ReturnType<typeof build>, id: string) => v.pros.find((p) => p.professionalId === id)!;

describe("painel da aba Equipe", () => {
  it("parte dela + fica para o estabelecimento = faturado, em comissão, aluguel e na dona", () => {
    const v = build();
    expect(pro(v, "bia")).toMatchObject({ shareCents: 284800, salonCents: 427200, rentCents: 0, color: "rosa" });
    expect(pro(v, "lu")).toMatchObject({ salonCents: 80000, shareCents: 296000, rentCents: 80000, color: "lav" });
    expect(pro(v, "dona")).toMatchObject({ isOwner: true, shareCents: null, salonCents: 100000, rentCents: 0 });
    expect(v.total).toMatchObject({ receivedCents: 1188000, shareCents: 580800, salonCents: 607200, services: 7 });
    expect(v.total.shareCents! + v.total.salonCents!).toBe(v.total.receivedCents);
  });

  it("aluguel maior que o recebido deixa a parte dela negativa", () => {
    const v = build({ rows: [row("lu", "Lu", { bond: "rent", services: 1, receivedCents: 5000, rentCents: 80000 })] });
    expect(pro(v, "lu")).toMatchObject({ salonCents: 80000, shareCents: -75000 });
  });

  it("comissão desligada: sem divisão, nem no total", () => {
    const v = build({ commissionEnabled: false });
    expect(v.total).toMatchObject({ shareCents: null, salonCents: null, receivedCents: 1188000 });
    for (const p of v.pros) expect(p).toMatchObject({ shareCents: null, salonCents: null });
  });

  it("ordena por faturado (empate por nome), com participação e ticket", () => {
    const v = build({ rows: [row("z", "Zoe"), lu, dona, bia, row("a", "Ana")] });
    expect(v.pros.map((p) => p.professionalId)).toEqual(["bia", "lu", "dona", "a", "z"]);
    expect(Math.abs(v.pros.reduce((s, p) => s + p.sharePct, 0) - 100)).toBeLessThanOrEqual(v.pros.length);
    expect(pro(v, "bia")).toMatchObject({ sharePct: 60, ticketCents: 178000 });
    expect(pro(v, "a")).toMatchObject({ sharePct: 0, ticketCents: null });
  });

  it("mês sem concluídos não divide por zero", () => {
    const v = build({ rows: [row("bia", "Bia")] });
    expect(v.total).toMatchObject({ receivedCents: 0, ticketCents: null, prevTicketCents: null });
    expect(pro(v, "bia")).toMatchObject({ ticketCents: null, sharePct: 0 });
    expect(JSON.stringify(v)).not.toContain("NaN");
    expect(v.teamWeekAvg).toEqual([0, 0, 0, 0, 0]);
  });

  it("compara com o mês anterior", () => {
    const v = build({ prevRows: [row("bia", "Bia", { services: 2, receivedCents: 30000 })] });
    expect(v.total).toMatchObject({ prevReceivedCents: 30000, prevTicketCents: 15000 });
    expect(pro(v, "bia").prevReceivedCents).toBe(30000);
    expect(pro(v, "lu").prevReceivedCents).toBe(0);
  });

  it("semanas e serviços: por profissional, total e média de quem atendeu", () => {
    const rev = (name: string, cents: number) => ({ serviceId: name, name, cents, count: 1 });
    const five = ["A", "B", "C", "D", "E"].map((n, i) => rev(n, 500 - i));
    const v = build({
      weekly: [
        { professionalId: "bia", week: 0, cents: 10000 },
        { professionalId: "lu", week: 0, cents: 6000 },
        { professionalId: "bia", week: 4, cents: 1000 },
      ],
      services: { all: five, byPro: new Map([["bia", five]]) },
    });
    expect(pro(v, "bia").weeks).toEqual([10000, 0, 0, 0, 1000]);
    expect(v.total.weeks).toEqual([16000, 0, 0, 0, 1000]);
    expect(v.teamWeekAvg).toEqual([8000, 0, 0, 0, 1000]);
    expect(v.total.topServices.map((s) => s.name)).toEqual(["A", "B", "C", "D"]);
    expect(pro(v, "bia").topServices.map((s) => s.name)).toEqual(["A", "B", "C"]);
    expect(pro(v, "lu").topServices).toEqual([]);
  });

  it("faixas do mês: a quinta vai até o último dia e some em fevereiro de 28", () => {
    expect(weekLabelsOf("2026-12")).toEqual(["1–7", "8–14", "15–21", "22–28", "29–31"]);
    expect(weekLabelsOf("2026-02")).toEqual(["1–7", "8–14", "15–21", "22–28"]);
    expect(weekLabelsOf("2028-02")[4]).toBe("29–29");
    expect(build({ ym: "2026-02" }).total.weeks).toHaveLength(4);
  });
});
