import { describe, expect, it } from "vitest";
import { firstChargeAt } from "@/features/billing/first-charge";
import { LAUNCH_TRIAL_END } from "@/features/billing/trial";

const at = (iso: string) => firstChargeAt(LAUNCH_TRIAL_END, new Date(iso))?.toISOString() ?? null;

describe("firstChargeAt: primeira cobrança de quem assina no teste", () => {
  it("no meio do teste cobra no instante seguinte ao fim dele", () => {
    expect(at("2026-12-26T12:00:00Z")).toBe("2027-01-08T03:00:00.000Z");
  });

  it("faltando 30 s usa a folga de 10 min: a data nunca vai no passado", () => {
    expect(at("2027-01-08T02:59:30Z")).toBe("2027-01-08T03:09:30.000Z");
  });

  it("teste encerrado: null, cobra na hora", () => {
    expect(at("2027-01-08T02:59:59.999Z")).toBeNull();
    expect(at("2027-01-08T03:00:00Z")).toBeNull();
    expect(at("2027-03-01T12:00:00Z")).toBeNull();
  });
});
