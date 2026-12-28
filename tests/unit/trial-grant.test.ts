import { describe, expect, it } from "vitest";
import { extendedEnd, reservedEnd } from "@/features/billing/trial-grant";

const now = new Date("2026-12-28T15:00:00Z");
const end = new Date("2027-01-08T02:59:59.999Z");

describe("dias grátis", () => {
  it("conta existente: soma ao fim do teste, ou a hoje se já venceu", () => {
    expect(extendedEnd(end, 30, now)).toEqual(new Date("2027-02-07T02:59:59.999Z"));
    expect(extendedEnd(new Date("2026-12-01T00:00:00Z"), 30, now)).toEqual(new Date("2027-01-27T15:00:00Z"));
  });
  it("reserva: conta do cadastro e nunca encurta o teste padrão", () => {
    expect(reservedEnd(end, now, 30)).toEqual(new Date("2027-01-27T15:00:00Z"));
    expect(reservedEnd(end, now, 7)).toEqual(end);
  });
});
