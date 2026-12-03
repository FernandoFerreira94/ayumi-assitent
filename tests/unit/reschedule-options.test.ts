import { describe, expect, it } from "vitest";
import { candidateDays, pickRescheduleOptions } from "@/features/appointments/reschedule-options";

const all = ["09:00", "10:00", "11:00", "14:00", "15:00", "15:30", "16:30"];
const original = { date: "2026-12-04", time: "10:00" };

describe("pickRescheduleOptions", () => {
  it("pedido livre: vem primeiro e marcado como exato", () => {
    const days = [{ date: "2026-12-05", slots: all }];
    const out = pickRescheduleOptions({ days, pref: { date: "2026-12-05", time: "14:00", period: null }, original });
    expect(out[0]).toEqual({ date: "2026-12-05", time: "14:00", exact: true });
    expect(out.length).toBeLessThanOrEqual(4);
  });

  it("pedido ocupado: os mais perto (1 dia = 1 h), no máximo 2 por dia, nenhum exato", () => {
    const days = [
      { date: "2026-12-05", slots: ["09:00", "15:00", "15:30", "16:30"] },
      { date: "2026-12-06", slots: ["14:00"] },
      { date: "2026-12-08", slots: ["14:00"] },
    ];
    const out = pickRescheduleOptions({ days, pref: { date: "2026-12-05", time: "14:00", period: null }, original });
    expect(out).toEqual([
      { date: "2026-12-05", time: "15:00", exact: false },
      { date: "2026-12-06", time: "14:00", exact: false },
      { date: "2026-12-05", time: "15:30", exact: false },
      { date: "2026-12-08", time: "14:00", exact: false },
    ]);
  });

  it("só o dia: tenta manter o horário já agendado", () => {
    const days = [{ date: "2026-12-07", slots: all }];
    const out = pickRescheduleOptions({ days, pref: { date: "2026-12-07", time: null, period: null }, original });
    expect(out[0]).toMatchObject({ date: "2026-12-07", time: "10:00", exact: true });
  });

  it("período: fica dentro dele", () => {
    const days = [{ date: "2026-12-07", slots: all }];
    const out = pickRescheduleOptions({ days, pref: { date: "2026-12-07", time: null, period: "tarde" }, original });
    expect(out.every((o) => o.time >= "12:00")).toBe(true);
  });

  it("sem pedido: perto do dia e horário originais, sem repetir o próprio horário", () => {
    const days = [
      { date: "2026-12-04", slots: all },
      { date: "2026-12-05", slots: all },
    ];
    const out = pickRescheduleOptions({ days, pref: null, original });
    expect(out.some((o) => o.date === original.date && o.time === original.time)).toBe(false);
    expect(out[0]).toMatchObject({ date: "2026-12-04" });
    expect(out.every((o) => !o.exact)).toBe(true);
  });
});

describe("candidateDays", () => {
  it("3 antes e 7 depois, nunca antes de hoje", () => {
    const d = candidateDays("2026-12-04", "2026-12-03");
    expect(d[0]).toBe("2026-12-03");
    expect(d.at(-1)).toBe("2026-12-11");
  });
});
