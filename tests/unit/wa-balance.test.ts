import { describe, expect, it } from "vitest";
import { packValidUntil } from "@/features/billing/packs";
import { WA_UNITS, computeBalance, waLevel, waMonth } from "@/features/billing/wa-balance";

const D = (s: string) => new Date(s);
const pack = (id: string, messages: number, paid: string) => ({
  id,
  messages,
  paidAt: D(paid),
  validUntil: packValidUntil(D(paid)),
});
const cur = (month: string, used: number, franchise = 1200) => ({ month, used, franchise });

describe("saldo único de mensagens do WhatsApp", () => {
  it("pesos", () => expect(WA_UNITS).toEqual({ notice: 1, marketing: 10 }));

  it("mês é o de Brasília", () => {
    expect(waMonth(D("2027-01-01T02:59:59Z"))).toBe("2026-12");
    expect(waMonth(D("2027-01-01T03:00:00Z"))).toBe("2027-01");
  });

  it("plano primeiro, depois pacote", () => {
    const b = computeBalance({
      current: cur("2026-12", 1500),
      past: [],
      packs: [pack("a", 500, "2026-12-10T12:00:00Z")],
      now: D("2026-12-20T12:00:00Z"),
    });
    expect(b).toEqual({
      limit: 1700,
      used: 1500,
      planLeft: 0,
      packLeft: 200,
      remaining: 200,
      packLimit: 500,
      packCount: 1,
      packUntil: packValidUntil(D("2026-12-10T12:00:00Z")),
    });
  });

  it("o que o pacote cobriu em dezembro não volta em janeiro, e o do plano não acumula", () => {
    const b = computeBalance({
      current: cur("2027-01", 100),
      past: [cur("2026-12", 1500)],
      packs: [pack("a", 500, "2026-12-10T12:00:00Z")],
      now: D("2027-01-05T12:00:00Z"),
    });
    expect(b).toEqual({
      limit: 1400,
      used: 100,
      planLeft: 1100,
      packLeft: 200,
      remaining: 1300,
      packLimit: 200,
      packCount: 1,
      packUntil: packValidUntil(D("2026-12-10T12:00:00Z")),
    });
  });

  it("gasta antes o pacote que vence antes", () => {
    // janeiro excede 300: sai do pacote de dezembro; em fevereiro o de janeiro está inteiro
    const packs = [pack("b", 1000, "2027-01-02T12:00:00Z"), pack("a", 500, "2026-12-10T12:00:00Z")];
    const b = computeBalance({
      current: cur("2027-02", 0),
      past: [cur("2027-01", 1500)],
      packs,
      now: D("2027-02-03T12:00:00Z"),
    });
    expect(b.packLeft).toBe(1000);
  });

  it("pacote de janeiro não paga o excedente de dezembro", () => {
    const b = computeBalance({
      current: cur("2027-01", 0),
      past: [cur("2026-12", 1500)],
      packs: [pack("b", 500, "2027-01-02T12:00:00Z")],
      now: D("2027-01-03T12:00:00Z"),
    });
    expect(b.packLeft).toBe(500);
  });

  it("pacote vencido não conta e o saldo nunca fica negativo", () => {
    const b = computeBalance({
      current: cur("2027-02", 1300),
      past: [],
      packs: [pack("a", 500, "2026-12-10T12:00:00Z")],
      now: D("2027-02-01T12:00:00Z"),
    });
    expect(b).toMatchObject({ planLeft: 0, packLeft: 0, remaining: 0 });
  });
});

describe("situação do saldo", () => {
  const at = (used: number, packs: ReturnType<typeof pack>[] = []) =>
    computeBalance({ current: cur("2026-12", used), past: [], packs, now: D("2026-12-20T12:00:00Z") });

  it.each([
    [959, "ok"],
    [960, "warn"],
    [1199, "warn"],
    [1200, "stop"],
  ])("franquia de 1.200 com %i usadas = %s", (used, level) => expect(waLevel(at(used))).toBe(level));

  it("o pacote entra no limite do aviso", () => {
    const packs = [pack("a", 500, "2026-12-10T12:00:00Z")];
    const b = at(1200, packs);
    expect(b).toMatchObject({ limit: 1700, packLimit: 500 });
    expect(waLevel(b)).toBe("ok");
    expect(waLevel(at(1360, packs))).toBe("warn");
  });

  it("conta os pacotes com saldo e mostra o vencimento do primeiro", () => {
    const b = at(0, [pack("b", 500, "2026-12-05T12:00:00Z"), pack("a", 500, "2026-11-10T12:00:00Z")]);
    expect(b.packCount).toBe(2);
    expect(b.packUntil).toEqual(D("2027-01-01T03:00:00Z"));
  });

  it("sem pacote: zero e sem data", () => {
    expect(at(0)).toMatchObject({ packLimit: 0, packCount: 0, packUntil: null });
  });

  it("pacote já gasto em mês passado não é contado", () => {
    const b = computeBalance({
      current: cur("2026-12", 0),
      past: [cur("2026-11", 1700)],
      packs: [pack("a", 500, "2026-11-10T12:00:00Z")],
      now: D("2026-12-20T12:00:00Z"),
    });
    expect(b).toMatchObject({ packLimit: 0, packCount: 0, packUntil: null });
  });

  it("faixa reduzida com mais uso do que a franquia = stop", () => expect(waLevel(at(2000))).toBe("stop"));
});
