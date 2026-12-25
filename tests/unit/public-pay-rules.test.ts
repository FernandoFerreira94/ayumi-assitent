import { describe, expect, it } from "vitest";
import { asksDeposit, canPayFor, HOLD_MINUTES, PIX_HOLD_MINUTES, payAmount, payOptions, payChoices, pixHoldUntil, type PayWay } from "@/features/public-booking/pay-rules";

const cfg = (o: Partial<{ needsOk: boolean; payFull: boolean; way: PayWay | null }> = {}) => ({
  needsOk: false,
  payFull: false,
  way: null,
  ...o,
});

describe("payOptions", () => {
  it("espera meu ok: só local, mesmo com sinal (a dona decide a cobrança na aprovação)", () => {
    expect(payOptions({ depositRequired: false }, cfg({ needsOk: true, payFull: true, way: "mercadopago" }))).toEqual(["local"]);
    expect(payOptions({ depositRequired: true }, cfg({ needsOk: true, way: "mercadopago" }))).toEqual(["local"]);
  });
  it("sem sinal: local, e pagar tudo só com payFull e Mercado Pago", () => {
    expect(payOptions({ depositRequired: false }, cfg())).toEqual(["local"]);
    expect(payOptions({ depositRequired: false }, cfg({ payFull: true }))).toEqual(["local"]);
    expect(payOptions({ depositRequired: false }, cfg({ way: "mercadopago" }))).toEqual(["local"]);
    expect(payOptions({ depositRequired: false }, cfg({ payFull: true, way: "mercadopago" }))).toEqual(["local", "full"]);
  });
  it("com sinal: precisa de pagamento online; vazio = chame no WhatsApp", () => {
    expect(payOptions({ depositRequired: true }, cfg())).toEqual([]);
    expect(payOptions({ depositRequired: true }, cfg({ payFull: true }))).toEqual([]);
    expect(payOptions({ depositRequired: true }, cfg({ way: "mercadopago" }))).toEqual(["deposit"]);
    expect(payOptions({ depositRequired: true }, cfg({ way: "mercadopago", payFull: true }))).toEqual(["deposit", "full"]);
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

describe("sinal geral", () => {
  const svc = { depositRequired: false, priceCents: 10000 };
  it("o serviço que pede sinal continua pedindo, com ou sem meio de receber", () => {
    expect(asksDeposit({ depositRequired: true, priceCents: 0 }, { deposit: false, pct: 0, way: null })).toBe(true);
  });
  it("o sinal geral vale com meio, % e preço", () => {
    expect(asksDeposit(svc, { deposit: true, pct: 30, way: "pix" })).toBe(true);
    expect(asksDeposit(svc, { deposit: false, pct: 30, way: "pix" })).toBe(false);
    expect(asksDeposit(svc, { deposit: true, pct: 30, way: null })).toBe(false);
    expect(asksDeposit(svc, { deposit: true, pct: 0, way: "pix" })).toBe(false);
    expect(asksDeposit({ ...svc, priceCents: 0 }, { deposit: true, pct: 30, way: "pix" })).toBe(false);
  });
});

describe("reserva por Pix", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  const inMin = (n: number) => new Date(now.getTime() + n * 60_000);
  it("2 horas, ou até 30 min antes do horário; com menos de 1 h não reserva", () => {
    expect(PIX_HOLD_MINUTES).toBe(120);
    expect(pixHoldUntil(inMin(24 * 60), now)).toEqual(inMin(120));
    expect(pixHoldUntil(inMin(90), now)).toEqual(inMin(60));
    expect(pixHoldUntil(inMin(60), now)).toEqual(inMin(30));
    expect(pixHoldUntil(inMin(59), now)).toBeNull();
  });
  it("dá para pagar por Pix a partir de 1 h; pelo Mercado Pago a regra não muda", () => {
    expect(canPayFor(inMin(60), now, "pix")).toBe(true);
    expect(canPayFor(inMin(59), now, "pix")).toBe(false);
    expect(canPayFor(inMin(60), now)).toBe(false);
  });
  it("as opções com Pix são as mesmas do Mercado Pago", () => {
    expect(payOptions({ depositRequired: true }, cfg({ way: "pix" }))).toEqual(["deposit"]);
    expect(payOptions({ depositRequired: true }, cfg({ way: "pix", payFull: true }))).toEqual(["deposit", "full"]);
    expect(payOptions({ depositRequired: true }, cfg({ way: "pix", needsOk: true }))).toEqual(["local"]);
  });
});
