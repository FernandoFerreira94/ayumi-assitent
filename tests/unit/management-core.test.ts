import { describe, expect, it } from "vitest";
import {
  freeSlotsTip,
  noShowRate,
  occupancy,
  openMinutes,
  settlementOf,
  shiftOf,
  tipLabel,
  type Shift,
} from "@/features/management/core";
import type { Day } from "@/features/hours/slots";
import { dayRange, toInstant } from "@/lib/dates";

// 01/12/2026 é uma terça-feira (weekday 2). Instantes montados no fuso do estúdio (-03:00).
const TUE = "2026-12-01";
const at = (time: string) => toInstant(TUE, time);
const week = (tuesday: Day): Day[] => [null, null, tuesday, null, null, null, null];
const tuesday9to18: Day = { opens: "09:00", closes: "18:00", breakStart: "12:00", breakEnd: "13:00" };
const wholeDay = dayRange(TUE);
const later = new Date("2027-01-01T00:00:00-03:00");

describe("occupancy", () => {
  it("sem expediente é null, nunca NaN nem 100%", () => {
    expect(occupancy(0, 0)).toBeNull();
    expect(occupancy(120, 0)).toBeNull();
    expect(occupancy(0, -10)).toBeNull();
  });
  it("arredonda e limita a 100", () => {
    expect(occupancy(390, 500)).toBe(78);
    expect(occupancy(600, 500)).toBe(100);
  });
});

describe("noShowRate", () => {
  it("sem atendimentos é null", () => expect(noShowRate(0, 0)).toBeNull());
  it("percentual de faltas sobre concluídos + faltas", () => expect(noShowRate(94, 6)).toBe(6));
});

describe("openMinutes", () => {
  it("terça 09–18 com pausa 12–13, um dia → 480", () => {
    expect(openMinutes(week(tuesday9to18), [], wholeDay, later)).toBe(480);
  });
  it("bloqueio 14–16 desconta → 360", () => {
    expect(openMinutes(week(tuesday9to18), [{ start: at("14:00"), end: at("16:00") }], wholeDay, later)).toBe(360);
  });
  it("bloqueios sobrepostos contam uma vez → 300", () => {
    const blocks = [
      { start: at("14:00"), end: at("16:00") },
      { start: at("15:00"), end: at("17:00") },
    ];
    expect(openMinutes(week(tuesday9to18), blocks, wholeDay, later)).toBe(300);
  });
  it("só conta até agora (11:00) → 120", () => {
    expect(openMinutes(week(tuesday9to18), [], wholeDay, at("11:00"))).toBe(120);
  });
  it("profissional sem expediente → 0 e ocupação null", () => {
    const open = openMinutes(
      Array.from({ length: 7 }, () => null),
      [],
      wholeDay,
      later,
    );
    expect(open).toBe(0);
    expect(occupancy(0, open)).toBeNull();
  });
  it("dia todo bloqueado → 0 e ocupação null", () => {
    const open = openMinutes(week(tuesday9to18), [{ start: wholeDay[0], end: wholeDay[1] }], wholeDay, later);
    expect(open).toBe(0);
    expect(occupancy(60, open)).toBeNull();
  });
  it("bloqueio que cobre a pausa não desconta a pausa de novo", () => {
    expect(openMinutes(week(tuesday9to18), [{ start: at("11:00"), end: at("14:00") }], wholeDay, later)).toBe(360);
  });
  it("período de vários dias soma cada dia de expediente", () => {
    // 30/11 (seg) a 07/12 (seg, exclusivo): só uma terça no meio
    const from = new Date("2026-11-30T00:00:00-03:00");
    const to = new Date("2026-12-07T00:00:00-03:00");
    expect(openMinutes(week(tuesday9to18), [], [from, to], later)).toBe(480);
  });
  it("período ainda não começado → 0", () => {
    expect(openMinutes(week(tuesday9to18), [], wholeDay, new Date("2026-11-30T12:00:00-03:00"))).toBe(0);
  });
});

describe("shiftOf", () => {
  it("manhã < 12h, tarde 12h–18h, noite ≥ 18h, no horário local", () => {
    expect(shiftOf(at("11:59"))).toBe("manha");
    expect(shiftOf(at("12:00"))).toBe("tarde");
    expect(shiftOf(at("17:59"))).toBe("tarde");
    expect(shiftOf(at("18:00"))).toBe("noite");
  });
});

describe("freeSlotsTip", () => {
  const shifts: Shift[] = ["manha", "tarde", "noite"];
  const grid = (rates: Record<string, number>) =>
    [1, 2, 3, 4, 5, 6].flatMap((weekday) =>
      shifts.map((shift) => ({ weekday, shift, open: 100, booked: rates[`${weekday}-${shift}`] ?? 80 })),
    );

  it("ter e qua de manhã vazias → dica com os dois dias", () => {
    const tip = freeSlotsTip(grid({ "2-manha": 20, "3-manha": 30 }));
    expect(tip).toEqual({ weekdays: [2, 3], shift: "manha" });
    expect(tipLabel(tip!)).toBe("ter e qua de manhã");
  });
  it("tudo ≥ 50% → null", () => {
    expect(freeSlotsTip(grid({ "2-manha": 50 }))).toBeNull();
  });
  it("turnos diferentes → só a pior", () => {
    const tip = freeSlotsTip(grid({ "4-noite": 10, "3-manha": 30 }));
    expect(tip).toEqual({ weekdays: [4], shift: "noite" });
    expect(tipLabel(tip!)).toBe("qui à noite");
  });
  it("mesmo turno devolve os dias em ordem crescente", () => {
    expect(freeSlotsTip(grid({ "5-tarde": 10, "1-tarde": 30 }))).toEqual({ weekdays: [1, 5], shift: "tarde" });
  });
  it("ignora células sem expediente", () => {
    const cells = [
      { weekday: 0, shift: "manha" as const, open: 0, booked: 0 },
      { weekday: 6, shift: "manha" as const, open: 100, booked: 90 },
    ];
    expect(freeSlotsTip(cells)).toBeNull();
    expect(freeSlotsTip([])).toBeNull();
  });
  it("segunda célula ≥ 50% não entra na dica", () => {
    const cells = [
      { weekday: 2, shift: "tarde" as const, open: 100, booked: 20 },
      { weekday: 3, shift: "tarde" as const, open: 100, booked: 70 },
    ];
    expect(freeSlotsTip(cells)).toEqual({ weekdays: [2], shift: "tarde" });
    expect(tipLabel({ weekdays: [2], shift: "tarde" })).toBe("ter à tarde");
  });
});

describe("settlementOf", () => {
  it("valor sem sinal e o lado do acerto", () => {
    expect(settlementOf(284800, "pay_professional")).toEqual({ cents: 284800, side: "a pagar" });
    expect(settlementOf(-90000, "receive_from_professional")).toEqual({ cents: 90000, side: "a receber" });
  });

  it("saldo zero ou sem direção: valor sem lado; sem saldo: null", () => {
    expect(settlementOf(0, "pay_professional")).toEqual({ cents: 0, side: null });
    expect(settlementOf(500, null)).toEqual({ cents: 500, side: null });
    expect(settlementOf(null, null)).toBeNull();
  });
});
