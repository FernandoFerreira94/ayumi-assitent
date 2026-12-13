import { describe, expect, it } from "vitest";
import { fits, preferenceText, shiftOf, WAITLIST_DAYS } from "@/features/waitlist/rules";

describe("lista de espera: regras", () => {
  it("vale 30 dias", () => expect(WAITLIST_DAYS).toBe(30));

  it("turno pelo horário: manhã < 12h, tarde < 18h, noite a partir de 18h", () => {
    expect(shiftOf("11:30")).toBe("manha");
    expect(shiftOf("12:00")).toBe("tarde");
    expect(shiftOf("17:45")).toBe("tarde");
    expect(shiftOf("18:00")).toBe("noite");
  });

  it("horário serve quando dia e turno batem (quinta 10/12/2026 à tarde)", () => {
    const e = { weekdays: [4], shifts: ["tarde"] };
    expect(fits(e, "2026-12-10", "14:00")).toBe(true);
    expect(fits(e, "2026-12-10", "09:00")).toBe(false);
    expect(fits(e, "2026-12-11", "14:00")).toBe(false);
  });

  it("sem dia e sem turno marcado vale qualquer um", () => {
    expect(fits({ weekdays: [], shifts: [] }, "2026-12-13", "07:00")).toBe(true);
    expect(fits({ weekdays: [], shifts: ["noite"] }, "2026-12-13", "19:00")).toBe(true);
    expect(fits({ weekdays: [0], shifts: [] }, "2026-12-13", "07:00")).toBe(true);
  });
});

describe("lista de espera: texto da preferência", () => {
  it("resume dias e turnos", () => {
    expect(preferenceText([5, 4], ["tarde"])).toBe("qui/sex à tarde");
    expect(preferenceText([], ["manha", "noite"])).toBe("qualquer dia de manhã ou à noite");
    expect(preferenceText([1], [])).toBe("seg");
    expect(preferenceText([], [])).toBe("qualquer dia e horário");
  });
});
