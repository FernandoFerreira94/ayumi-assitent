import { describe, expect, it } from "vitest";
import { LAUNCH_TRIAL_END, TRIAL_DAYS, TRIAL_WARN_DAYS, trialEndFor, trialInfo } from "@/features/billing/trial";

describe("trialEndFor", () => {
  it("cadastro em dezembro termina no corte de lançamento", () => {
    expect(trialEndFor(new Date("2026-12-10T12:00:00Z")).getTime()).toBe(LAUNCH_TRIAL_END.getTime());
  });

  it("cadastro depois do corte ganha 7 dias", () => {
    expect(trialEndFor(new Date("2027-01-10T15:00:00Z")).toISOString()).toBe("2027-01-17T15:00:00.000Z");
  });

  it("constantes e corte", () => {
    expect(TRIAL_DAYS).toBe(7);
    expect(TRIAL_WARN_DAYS).toBe(3);
    expect(LAUNCH_TRIAL_END.toISOString()).toBe("2027-01-08T02:59:59.999Z");
  });
});

describe("trialInfo", () => {
  it("3 dias antes: faixa dos últimos dias", () => {
    expect(trialInfo(LAUNCH_TRIAL_END, new Date("2027-01-04T12:00:00Z"))).toEqual({
      active: true,
      daysLeft: 3,
      lastDays: true,
      lastDay: false,
    });
  });

  it("no último dia (20h em SP) daysLeft é 0", () => {
    const i = trialInfo(LAUNCH_TRIAL_END, new Date("2027-01-07T23:00:00Z"));
    expect(i).toMatchObject({ active: true, daysLeft: 0, lastDays: true, lastDay: true });
  });

  it("depois do fim não está ativo", () => {
    const i = trialInfo(LAUNCH_TRIAL_END, new Date("2027-01-08T03:00:00Z"));
    expect(i).toMatchObject({ active: false, lastDays: false, lastDay: false });
  });

  it("longe do fim não mostra faixa", () => {
    expect(trialInfo(LAUNCH_TRIAL_END, new Date("2027-01-02T12:00:00Z")).lastDays).toBe(false);
  });
});
