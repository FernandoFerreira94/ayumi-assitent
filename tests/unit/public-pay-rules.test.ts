import { describe, expect, it } from "vitest";
import { canPayFor, HOLD_MINUTES, payAmount, payOptions, payChoices } from "@/features/public-booking/pay-rules";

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

describe("canPayFor", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  it("não cabe link para horário a menos de 2h30", () => {
    expect(canPayFor(new Date("2026-12-10T14:29:00Z"), now)).toBe(false);
    expect(canPayFor(new Date("2026-12-10T12:30:00Z"), now)).toBe(false);
  });
  it("cabe a partir de 2h30 (2 h de antecedência + 30 min do Pix)", () => {
    expect(canPayFor(new Date("2026-12-10T14:30:00Z"), now)).toBe(true);
    expect(canPayFor(new Date("2026-12-12T14:00:00Z"), now)).toBe(true);
  });
});

describe("payChoices", () => {
  it("horário perto: só 'no atendimento'; serviço com sinal fica sem opção", () => {
    expect(payChoices(["local", "full"], false)).toEqual(["local"]);
    expect(payChoices(["deposit", "full"], false)).toEqual([]);
  });
  it("horário que dá para pagar: mantém tudo", () => {
    expect(payChoices(["deposit", "full"], true)).toEqual(["deposit", "full"]);
  });
});
