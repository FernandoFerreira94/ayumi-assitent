import { describe, expect, it } from "vitest";
import {
  PAIRING_CODE_TTL_MS,
  PAIRING_SHOWN_MS,
  formatClock,
  pairingExpiresAt,
  pairingTimer,
} from "@/features/whatsapp/pairing-timer";

describe("timer do código de pareamento", () => {
  const t0 = 1_700_000_000_000;
  const exp = pairingExpiresAt(t0);

  it("mostra 40 s (45 s da Evolution menos a margem) a partir de quando o código chegou", () => {
    expect(PAIRING_CODE_TTL_MS).toBe(45_000);
    expect(PAIRING_SHOWN_MS).toBe(40_000);
    expect(exp - t0).toBe(40_000);
    expect(pairingTimer(exp, t0)).toEqual({ phase: "valid", seconds: 40, clock: "0:40", progress: 1 });
  });

  it("conta pelo relógio: arredonda o segundo para cima e a barra anda em passos de 1 s", () => {
    expect(pairingTimer(exp, t0 + 1_500)).toMatchObject({ phase: "valid", seconds: 39, clock: "0:39" });
    expect(pairingTimer(exp, t0 + 2_000).seconds).toBe(38);
    expect(pairingTimer(exp, t0 + 2_000).progress).toBeCloseTo(38 / 40);
  });

  it("últimos 10 s viram 'perto de vencer'", () => {
    expect(pairingTimer(exp, t0 + 29_999).phase).toBe("valid");
    expect(pairingTimer(exp, t0 + 30_000)).toMatchObject({ phase: "ending", clock: "0:10" });
    expect(pairingTimer(exp, t0 + 39_001)).toMatchObject({ phase: "ending", clock: "0:01" });
  });

  it("vence no prazo e continua vencido depois (app voltou do segundo plano muito depois)", () => {
    expect(pairingTimer(exp, exp)).toEqual({ phase: "expired", seconds: 0, clock: "0:00", progress: 0 });
    expect(pairingTimer(exp, exp + 10 * 60_000)).toMatchObject({ phase: "expired", seconds: 0 });
  });

  it("relógio relativo ao prazo, sem depender de quantos ticks rodaram", () => {
    // Aba congelada por 25 s: o estado salta direto, sem descontar tick a tick
    expect(pairingTimer(exp, t0 + 25_000)).toMatchObject({ phase: "valid", clock: "0:15" });
  });

  it("formata minutos e segundos", () => {
    expect(formatClock(0)).toBe("0:00");
    expect(formatClock(8)).toBe("0:08");
    expect(formatClock(75)).toBe("1:15");
  });
});
