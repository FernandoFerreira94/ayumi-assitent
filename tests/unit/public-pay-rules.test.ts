import { describe, expect, it } from "vitest";
import { HOLD_MINUTES, payAmount, payOptions } from "@/features/public-booking/pay-rules";

const cfg = (o: Partial<{ needsOk: boolean; payFull: boolean; payOnline: boolean }> = {}) => ({
  needsOk: false,
  payFull: false,
  payOnline: false,
  ...o,
});

describe("payOptions", () => {
  it("espera meu ok: só local, mesmo com sinal (a dona decide a cobrança na aprovação)", () => {
    expect(payOptions({ depositRequired: false }, cfg({ needsOk: true, payFull: true, payOnline: true }))).toEqual(["local"]);
    expect(payOptions({ depositRequired: true }, cfg({ needsOk: true, payOnline: true }))).toEqual(["local"]);
  });
  it("sem sinal: local, e pagar tudo só com payFull e Mercado Pago", () => {
    expect(payOptions({ depositRequired: false }, cfg())).toEqual(["local"]);
    expect(payOptions({ depositRequired: false }, cfg({ payFull: true }))).toEqual(["local"]);
    expect(payOptions({ depositRequired: false }, cfg({ payOnline: true }))).toEqual(["local"]);
    expect(payOptions({ depositRequired: false }, cfg({ payFull: true, payOnline: true }))).toEqual(["local", "full"]);
  });
  it("com sinal: precisa de pagamento online; vazio = chame no WhatsApp", () => {
    expect(payOptions({ depositRequired: true }, cfg())).toEqual([]);
    expect(payOptions({ depositRequired: true }, cfg({ payFull: true }))).toEqual([]);
    expect(payOptions({ depositRequired: true }, cfg({ payOnline: true }))).toEqual(["deposit"]);
    expect(payOptions({ depositRequired: true }, cfg({ payOnline: true, payFull: true }))).toEqual(["deposit", "full"]);
  });
});

describe("payAmount", () => {
  it("sinal é a porcentagem arredondada, tudo é o preço, local é zero", () => {
    expect(payAmount("deposit", 6500, 30)).toBe(1950);
    expect(payAmount("deposit", 3333, 30)).toBe(1000);
    expect(payAmount("full", 6500, 30)).toBe(6500);
    expect(payAmount("local", 6500, 30)).toBe(0);
  });
  it("reserva de 30 minutos", () => {
    expect(HOLD_MINUTES).toBe(30);
  });
});
