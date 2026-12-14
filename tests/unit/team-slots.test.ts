// @vitest-environment node
import { describe, expect, it } from "vitest";
import { teamFreeSlots } from "@/features/hours/team-slots";
import { toInstant } from "@/lib/dates";

const date = "2030-04-16";
const at = (t: string) => toInstant(date, t);
const day = { opens: "09:00", closes: "12:00" };
const ana = { id: "ana", day, busy: [] };
const bia = { id: "bia", day, busy: [{ startsAt: at("09:00"), endsAt: at("10:00") }] };
const free = (slots: { time: string; free: string[] }[], time: string) => slots.find((s) => s.time === time)?.free;

describe("teamFreeSlots", () => {
  it("une os horários e diz quem está livre em cada um, na ordem recebida", () => {
    const s = teamFreeSlots({ date, durationMin: 60, pros: [ana, bia] });
    expect(free(s, "09:00")).toEqual(["ana"]);
    expect(free(s, "10:00")).toEqual(["ana", "bia"]);
    expect(s.map((x) => x.time)).toEqual(["09:00", "09:30", "10:00", "10:30", "11:00"]);
  });

  it("quem está de folga nunca aparece", () => {
    const s = teamFreeSlots({ date, durationMin: 60, pros: [ana, { id: "bia", day: null, busy: [] }] });
    expect(s.every((x) => !x.free.includes("bia"))).toBe(true);
  });

  it("respeita a pausa de cada uma", () => {
    const pausada = { id: "bia", day: { ...day, breakStart: "10:00", breakEnd: "11:00" }, busy: [] };
    const s = teamFreeSlots({ date, durationMin: 60, pros: [ana, pausada] });
    expect(free(s, "10:00")).toEqual(["ana"]);
    expect(free(s, "11:00")).toEqual(["ana", "bia"]);
  });

  it("notBefore corta o que já passou", () => {
    const s = teamFreeSlots({ date, durationMin: 60, pros: [ana], notBefore: at("10:15") });
    expect(s.map((x) => x.time)).toEqual(["10:30", "11:00"]);
  });

  it("sem profissionais não há vagas", () => {
    expect(teamFreeSlots({ date, durationMin: 60, pros: [] })).toEqual([]);
  });
});
