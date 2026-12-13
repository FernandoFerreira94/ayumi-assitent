import { describe, expect, it } from "vitest";
import { repriceEligible, repriceText } from "@/features/services/reprice";

const now = new Date("2031-03-05T12:00:00Z");
const base = {
  status: "confirmed",
  startsAt: new Date("2031-03-10T17:00:00Z"),
  paidCents: 0,
  clientPackageId: null,
  promotionId: null,
  birthdayGiftId: null,
  discountCents: 0,
  depositRequestedCents: null,
};

describe("repriceEligible", () => {
  it("futuro sem nada → true", () => expect(repriceEligible(base, now)).toBe(true));
  it.each([
    ["pago", { paidCents: 100 }],
    ["pacote", { clientPackageId: "x" }],
    ["promoção", { promotionId: "x" }],
    ["presente", { birthdayGiftId: "x" }],
    ["desconto", { discountCents: 500 }],
    ["sinal pedido", { depositRequestedCents: 2000 }],
    ["passado", { startsAt: new Date("2031-03-01T17:00:00Z") }],
    ["concluído", { status: "done" }],
    ["cancelado", { status: "cancelled" }],
  ])("%s → false", (_n, patch) => expect(repriceEligible({ ...base, ...patch }, now)).toBe(false));
});

describe("repriceText", () => {
  it("monta o aviso", () =>
    expect(repriceText({ firstName: "Ana", service: "Limpeza de pele", startsAt: new Date("2026-12-10T17:00:00Z"), priceCents: 9000 })).toBe(
      "Oi, Ana! O valor de Limpeza de pele no seu horário de 10/12 às 14h passou a ser R$ 90. Qualquer dúvida, é só falar 💜",
    ));
});
