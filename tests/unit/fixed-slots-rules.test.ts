import { describe, expect, it } from "vitest";
import {
  checkDate,
  firstDates,
  fixedLabel,
  fixedScheduleText,
  nextDates,
  PREVIEW_COUNT,
  WINDOW_DAYS,
  type FixedRule,
} from "@/features/fixed-slots/rules";
import { toInstant } from "@/lib/dates";

const friday = (everyWeeks: 1 | 2 | 4 = 1): FixedRule => ({
  weekday: 5,
  time: "18:00",
  everyWeeks,
  startsOn: "2026-12-13",
});

describe("datas do horário fixo", () => {
  it("toda semana, atravessando o ano", () => {
    expect(nextDates(friday(), "2026-12-13", "2027-01-10")).toEqual([
      "2026-12-18",
      "2026-12-25",
      "2027-01-01",
      "2027-01-08",
    ]);
  });

  it("a cada 2 semanas", () => {
    expect(nextDates(friday(2), "2026-12-13", "2027-01-31")).toEqual([
      "2026-12-18",
      "2027-01-01",
      "2027-01-15",
      "2027-01-29",
    ]);
  });

  it("começar a olhar depois não muda a fase", () => {
    expect(nextDates(friday(2), "2026-12-26", "2027-01-31")[0]).toBe("2027-01-01");
  });

  it("antes de startsOn não marca nada", () => {
    expect(nextDates({ ...friday(), startsOn: "2027-01-01" }, "2026-12-13", "2027-01-10")).toEqual([
      "2027-01-01",
      "2027-01-08",
    ]);
  });

  it("firstDates devolve as N primeiras", () => {
    expect(firstDates(friday(4), "2026-12-13", PREVIEW_COUNT)).toEqual(["2026-12-18", "2027-01-15", "2027-02-12"]);
    expect(WINDOW_DAYS).toBe(28);
  });
});

describe("checkDate", () => {
  const date = "2026-12-18";
  const day = { opens: "09:00", closes: "19:00", breakStart: "12:00", breakEnd: "13:00" };
  const span = { startsAt: toInstant(date, "18:30"), endsAt: toInstant(date, "19:00") };
  const check = (over: Partial<Parameters<typeof checkDate>[0]> = {}) =>
    checkDate({ date, time: "18:00", durationMin: 60, day, busy: [], blocks: [], holidays: [], ...over });

  it("livre", () => expect(check()).toBe("free"));
  it("fechado: dia sem expediente, antes de abrir, depois de fechar e na pausa", () => {
    expect(check({ day: null })).toBe("closed");
    expect(check({ time: "08:30" })).toBe("closed");
    expect(check({ day: { opens: "09:00", closes: "18:30" } })).toBe("closed");
    expect(check({ time: "12:30" })).toBe("closed");
  });
  it("bloqueado vence ocupado", () => expect(check({ blocks: [span], busy: [span] })).toBe("blocked"));
  it("ocupado", () => expect(check({ busy: [span] })).toBe("busy"));
  it("encostado não conta como ocupado", () => {
    expect(check({ busy: [{ startsAt: toInstant(date, "17:00"), endsAt: toInstant(date, "18:00") }] })).toBe("free");
  });
  it("feriado só quando o resto está livre", () => {
    expect(check({ holidays: [date] })).toBe("holiday");
    expect(check({ holidays: [date], busy: [span] })).toBe("busy");
  });
});

describe("textos", () => {
  it("rótulo dos 3 ritmos, com o gênero do dia", () => {
    expect(fixedLabel(friday())).toBe("toda sexta, 18:00");
    expect(fixedLabel(friday(2))).toBe("a cada 2 semanas, sexta, 18:00");
    expect(fixedLabel(friday(4))).toBe("a cada 4 semanas, sexta, 18:00");
    expect(fixedLabel({ ...friday(), weekday: 6 })).toBe("todo sábado, 18:00");
  });

  const dates = ["2026-12-19", "2026-12-26", "2027-01-02", "2027-01-09"];

  it("mensagem do horário fixo", () => {
    expect(fixedScheduleText({ clientFirstName: "Ana", label: "toda sexta, 18:00", service: "Corte", dates })).toBe(
      "Oi, Ana! Seu horário fixo ficou toda sexta, 18:00 (Corte).\nPróximas: 19/12, 26/12, 02/01 e 09/01.\nEu te lembro um dia antes de cada uma.",
    );
  });

  it("mensagem do agendar todas", () => {
    expect(fixedScheduleText({ clientFirstName: "Ana", label: null, service: "Corte", dates: dates.slice(0, 1) })).toBe(
      "Oi, Ana! Suas sessões de Corte ficaram marcadas:\nPróximas: 19/12.\nEu te lembro um dia antes de cada uma.",
    );
  });
});
