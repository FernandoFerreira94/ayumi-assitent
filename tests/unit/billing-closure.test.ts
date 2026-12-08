import { describe, expect, it } from "vitest";
import {
  PURGE_WARN_DAYS,
  READ_ONLY_DAYS,
  accountPhase,
  closureDates,
} from "@/features/billing/closure";

describe("closureDates", () => {
  it("os 90 dias contam do fim do período pago; aviso 7 dias antes", () => {
    const d = closureDates(new Date("2027-01-07T03:00:00Z"));
    expect(d.readOnlyFrom.toISOString()).toBe("2027-01-07T03:00:00.000Z");
    expect(d.purgeAt.toISOString()).toBe("2027-04-07T03:00:00.000Z");
    expect(d.warnAt.toISOString()).toBe("2027-03-31T03:00:00.000Z");
  });

  it("constantes da regra", () => {
    expect(READ_ONLY_DAYS).toBe(90);
    expect(PURGE_WARN_DAYS).toBe(7);
  });

  it("não altera a data recebida", () => {
    const end = new Date("2027-01-07T03:00:00Z");
    closureDates(end);
    expect(end.toISOString()).toBe("2027-01-07T03:00:00.000Z");
  });
});

describe("accountPhase", () => {
  const d = new Date("2027-01-07T03:00:00Z");
  it("normal sem datas", () => {
    expect(accountPhase({ readOnlySince: null, closedAt: null })).toBe("normal");
  });
  it("read_only com readOnlySince", () => {
    expect(accountPhase({ readOnlySince: d, closedAt: null })).toBe("read_only");
  });
  it("closed vence read_only", () => {
    expect(accountPhase({ readOnlySince: d, closedAt: d })).toBe("closed");
    expect(accountPhase({ readOnlySince: null, closedAt: d })).toBe("closed");
  });
});
