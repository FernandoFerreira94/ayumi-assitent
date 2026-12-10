import { describe, expect, it } from "vitest";
import { PACKS } from "@/features/billing/plans";
import {
  activePackMessages,
  getPack,
  packValidUntil,
  packs,
  remainingMessages,
} from "@/features/billing/packs";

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

  it("remainingMessages soma franquia e pacotes, nunca negativo", () => {
    expect(remainingMessages(1200, 1200, [500])).toBe(500);
    expect(remainingMessages(1200, 1000, [])).toBe(200);
    expect(remainingMessages(1200, 1700, [500])).toBe(0);
    expect(remainingMessages(1200, 2000, [])).toBe(0);
    expect(remainingMessages(Infinity, 5000, [])).toBe(Infinity);
  });

  it("pacote vale até o fim do ciclo seguinte e não além", () => {
    const periodEnd = new Date("2027-01-07T03:00:00Z");
    const until = packValidUntil(periodEnd);
    expect(until.toISOString()).toBe("2027-02-07T03:00:00.000Z");
    const list = [
      { messages: 500, validUntil: until },
      { messages: 1000, validUntil: new Date("2027-01-01T00:00:00Z") },
    ];
    expect(activePackMessages(list, new Date("2027-01-20T00:00:00Z"))).toEqual([500]);
    expect(activePackMessages(list, new Date("2027-02-07T03:00:00Z"))).toEqual([]);
  });
});
