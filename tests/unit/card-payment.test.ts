import { describe, expect, it } from "vitest";
import { cardPayment, shortTotal } from "@/features/appointments/card-payment";
import { paymentView } from "@/features/appointments/payment";
import { formatBRL } from "@/lib/dates";

const start = new Date("2030-03-10T15:00:00Z");
const before = new Date("2030-03-09T12:00:00Z");
const after = new Date("2030-03-10T16:00:00Z");

describe("selo de pagamento no card do dia", () => {
  it("pago com Pix: selo com o preço e linha 'Pago · Pix'", () => {
    const v = paymentView({ paidAt: after, startsAt: start, status: "confirmed", paymentMethod: "pix", priceCents: 8000 });
    expect(cardPayment(v, 8000)).toEqual({
      kind: "paid",
      amount: formatBRL(8000),
      of: null,
      strong: "Pago",
      rest: "Pix",
      aria: ", pago com Pix",
    });
  });
  it("adiantado sem forma: linha só 'Pago'", () => {
    const v = paymentView({ paidAt: before, startsAt: start, status: "confirmed", paymentMethod: null, priceCents: 8000 });
    expect(cardPayment(v, 8000)).toMatchObject({ kind: "paid", strong: "Pago", rest: null });
  });
  it("concluído sem marcação conta como pago, sem forma", () => {
    const v = paymentView({ paidAt: null, startsAt: start, status: "done", paymentMethod: null, priceCents: 8000, now: after });
    expect(cardPayment(v, 8000)).toMatchObject({ kind: "paid", amount: formatBRL(8000), rest: null });
  });
  it("pago acima do preço: o selo mostra o preço, não o pago", () => {
    const v = paymentView({ paidAt: null, startsAt: start, status: "confirmed", paymentMethod: "pix", priceCents: 8000, paidCents: 9000 });
    expect(cardPayment(v, 8000)).toMatchObject({ kind: "paid", amount: formatBRL(8000) });
  });
  it("sinal: valor pago, 'de 120' e o que falta", () => {
    const v = paymentView({ paidAt: null, startsAt: start, status: "confirmed", paymentMethod: "pix", priceCents: 12000, paidCents: 3000 });
    expect(cardPayment(v, 12000)).toEqual({
      kind: "deposit",
      amount: formatBRL(3000),
      of: "de 120",
      strong: "Sinal pago",
      rest: "falta " + formatBRL(9000),
      aria: ", sinal de " + formatBRL(3000) + " pago, falta " + formatBRL(9000),
    });
  });
  it("a pagar, sinal pedido e serviço grátis não ganham selo", () => {
    const unpaid = paymentView({ paidAt: null, startsAt: start, status: "confirmed", paymentMethod: null, priceCents: 8000 });
    const requested = paymentView({
      paidAt: null,
      startsAt: start,
      status: "confirmed",
      paymentMethod: null,
      priceCents: 8000,
      depositRequestedCents: 3000,
    });
    const free = paymentView({ paidAt: null, startsAt: start, status: "confirmed", paymentMethod: null, priceCents: 0 });
    expect(requested.state).toBe("deposit_requested");
    expect(cardPayment(unpaid, 8000)).toBeNull();
    expect(cardPayment(requested, 8000)).toBeNull();
    expect(cardPayment(free, 0)).toBeNull();
  });
  it("faltou ou cancelado não ganha selo, mesmo pago ou com sinal (regra da carteira)", () => {
    const paid = paymentView({ paidAt: before, startsAt: start, status: "no_show", paymentMethod: "pix", priceCents: 8000 });
    const deposit = paymentView({ paidAt: null, startsAt: start, status: "no_show", paymentMethod: "pix", priceCents: 8000, paidCents: 3000 });
    expect(cardPayment(paid, 8000, "no_show")).toBeNull();
    expect(cardPayment(deposit, 8000, "no_show")).toBeNull();
    expect(cardPayment(paid, 8000, "cancelled")).toBeNull();
  });
  it("concluído grátis não ganha selo de R$ 0,00", () => {
    const v = paymentView({ paidAt: null, startsAt: start, status: "done", paymentMethod: null, priceCents: 0 });
    expect(cardPayment(v, 0, "done")).toBeNull();
  });
  it("pago com forma: leitor de tela ouve a forma, como no texto visível", () => {
    const v = paymentView({ paidAt: after, startsAt: start, status: "confirmed", paymentMethod: "pix", priceCents: 8000 });
    expect(cardPayment(v, 8000, "confirmed")?.aria).toBe(", pago com Pix");
  });
});

describe("total curto do sinal", () => {
  it("reais inteiros sem centavos; com centavos mostra; milhar com ponto", () => {
    expect(shortTotal(12000)).toBe("120");
    expect(shortTotal(12050)).toBe("120,50");
    expect(shortTotal(120000)).toBe("1.200");
  });
});
