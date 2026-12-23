import { describe, expect, it } from "vitest";
import { PACKS } from "@/features/billing/plans";
import { getPack, packValidUntil, packs } from "@/features/billing/packs";

describe("pacote de mensagens avulso", () => {
  it("ids e valores vêm do plans.json", () => {
    expect(packs).toEqual([
      { id: "msgs_500", cents: 4490, messages: 500 },
      { id: "msgs_1000", cents: 8490, messages: 1000 },
    ]);
    expect(packs.map((p) => p.cents)).toEqual(PACKS.map((p) => p.cents));
  });

  it("getPack: id desconhecido ou valor vindo do input não vale", () => {
    expect(getPack("msgs_500")?.cents).toBe(4490);
    expect(getPack("msgs_999")).toBeNull();
    expect(getPack({ id: "msgs_500", cents: 1 })).toBeNull();
  });

  it("pacote vale até o fim do mês civil seguinte ao do pagamento, em Brasília", () => {
    const until = (paidAt: string) => packValidUntil(new Date(paidAt)).toISOString();
    expect(until("2026-12-31T23:30:00Z")).toBe("2027-02-01T03:00:00.000Z");
    // Já é 1º de janeiro em UTC, mas ainda é dezembro em Brasília
    expect(until("2027-01-01T02:30:00Z")).toBe("2027-02-01T03:00:00.000Z");
  });
});
