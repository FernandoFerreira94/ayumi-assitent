import { describe, expect, it } from "vitest";
import { reservedSlots } from "@/features/appointments/reserved-slots";
import { toInstant } from "@/lib/dates";

const date = "2030-05-14";
const day = { opens: "08:00", closes: "18:00" };
const at = (t: string) => toInstant(date, t);
const span = (a: string, b: string) => ({ startsAt: at(a), endsAt: at(b) });
const args = { date, day, durationMin: 60, stepMin: 15 };

describe("reservedSlots", () => {
  it("lista os horários que só batem na reserva, com o id dela", () => {
    const out = reservedSlots({
      ...args,
      busy: [span("13:00", "14:00")],
      reserved: [{ id: "r1", ...span("10:00", "11:00") }],
    });
    const times = out.map((o) => o.time);
    expect(times).toContain("10:00");
    expect(times).toContain("09:15");
    expect(times).toContain("10:45");
    expect(times).not.toContain("09:00");
    expect(times).not.toContain("11:00");
    expect(times).not.toContain("12:15"); // bate no confirmado
    expect(out.every((o) => o.appointmentId === "r1")).toBe(true);
  });

  it("horário que esbarra em duas reservas não entra", () => {
    const out = reservedSlots({
      ...args,
      busy: [],
      reserved: [
        { id: "r1", ...span("10:00", "11:00") },
        { id: "r2", ...span("10:30", "11:30") },
      ],
    });
    const times = out.map((o) => o.time);
    expect(times).not.toContain("10:15");
    expect(times).toContain("09:15"); // só r1
    expect(times).toContain("11:15"); // só r2
  });

  it("horário que bate numa reserva e em outro ocupado não entra", () => {
    const out = reservedSlots({
      ...args,
      busy: [span("11:00", "12:00")],
      reserved: [{ id: "r1", ...span("10:00", "11:00") }],
    });
    expect(out.map((o) => o.time)).not.toContain("10:30");
  });

  it("sem reserva devolve vazio e respeita notBefore", () => {
    expect(reservedSlots({ ...args, busy: [], reserved: [] })).toEqual([]);
    const out = reservedSlots({
      ...args,
      busy: [],
      reserved: [{ id: "r1", ...span("10:00", "11:00") }],
      notBefore: at("10:00"),
    });
    expect(out.map((o) => o.time)).toEqual(["10:00", "10:15", "10:30", "10:45"]);
  });
});
