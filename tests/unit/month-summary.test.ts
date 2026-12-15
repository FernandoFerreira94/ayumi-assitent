import { describe, expect, it } from "vitest";
import { monthSummaryOf, type CommissionRow } from "@/features/team/commission";

const row: CommissionRow = {
  professionalId: "p",
  name: "Lu",
  bond: "rent",
  services: 2,
  receivedCents: 12000,
  heldCents: 5000,
  professionalCents: 12000,
  salonCents: 0,
  rentCents: 30000,
  salaryCents: null,
  workedDays: 2,
  direction: "receive_from_professional",
  balanceCents: -25000,
};

describe("monthSummaryOf (o que a folha da Equipe manda ao navegador da dona)", () => {
  it("aluguel: nenhum valor do dinheiro dos clientes dela (D1); o aluguel e o saldo ficam", () => {
    expect(monthSummaryOf(row)).toEqual({
      services: 2,
      receivedCents: null,
      professionalCents: null,
      salonCents: null,
      rentCents: 30000,
      salaryCents: null,
      workedDays: 2,
      direction: "receive_from_professional",
      balanceCents: -25000,
    });
  });

  it("parceria: os valores seguem", () => {
    expect(monthSummaryOf({ ...row, bond: "partner", salonCents: 7200, professionalCents: 4800 })).toMatchObject({
      receivedCents: 12000,
      professionalCents: 4800,
      salonCents: 7200,
    });
  });
});
