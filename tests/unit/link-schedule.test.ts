import { describe, expect, it } from "vitest";
import { LINK_HOURS, LINK_MIN_LEAD_MS, linkScheduleStillValid, parseLinkSchedule } from "@/features/payments/link-schedule";

const now = new Date("2026-12-04T17:00:00Z"); // 14:00 em Brasília
const day = "2026-12-14";

describe("parseLinkSchedule", () => {
  it("data e hora válidas viram o instante no fuso do estúdio", () =>
    expect(parseLinkSchedule("2026-12-09", "09:00", day, now)).toEqual(new Date("2026-12-09T12:00:00Z")));
  it("vazio = sem agendamento", () => {
    expect(parseLinkSchedule("", "", day, now)).toBeNull();
    expect(parseLinkSchedule(undefined, null, day, now)).toBeNull();
  });
  it("mesmo dia do horário é inválido", () => expect(parseLinkSchedule("2026-12-14", "09:00", day, now)).toBe("invalid"));
  it("dia passado é inválido", () => expect(parseLinkSchedule("2026-12-03", "09:00", day, now)).toBe("invalid"));
  it("menos de 15 min de antecedência é inválido", () =>
    expect(parseLinkSchedule("2026-12-04", "14:05", day, now)).toBe("invalid"));
  it("hoje com antecedência suficiente vale", () =>
    expect(parseLinkSchedule("2026-12-04", "18:00", day, now)).toEqual(new Date("2026-12-04T21:00:00Z")));
  it("hora fora do formato HH:MM é inválida", () =>
    expect(parseLinkSchedule("2026-12-09", "9h", day, now)).toBe("invalid"));
  it("data fora do formato é inválida", () =>
    expect(parseLinkSchedule("09/12/2026", "09:00", day, now)).toBe("invalid"));
  it("só data ou só hora é inválido", () => {
    expect(parseLinkSchedule("2026-12-09", "", day, now)).toBe("invalid");
    expect(parseLinkSchedule("", "09:00", day, now)).toBe("invalid");
  });
  it("no silêncio da noite sai às 6h", () =>
    expect(parseLinkSchedule("2026-12-09", "22:00", day, now)).toEqual(new Date("2026-12-10T09:00:00Z")));
});

describe("linkScheduleStillValid", () => {
  it("link em dia anterior ao do horário vale", () =>
    expect(linkScheduleStillValid(new Date("2026-12-09T12:00:00Z"), new Date("2026-12-14T13:00:00Z"))).toBe(true));
  it("horário remarcado para o dia do link invalida", () =>
    expect(linkScheduleStillValid(new Date("2026-12-14T12:00:00Z"), new Date("2026-12-14T21:00:00Z"))).toBe(false));
});

it("constantes", () => {
  expect(LINK_HOURS).toEqual(["09:00", "12:00", "18:00"]);
  expect(LINK_MIN_LEAD_MS).toBe(900_000);
});
