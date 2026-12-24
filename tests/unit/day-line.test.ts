import { describe, expect, it } from "vitest";
import { dayLine, leftLabel, progressPct, shortDay, trail, type LineRow } from "@/features/dashboard/day-line";

const date = "2030-06-12";
const at = (h: string, d = date) => new Date(`${d}T${h}:00-03:00`);
const m = (h: number, min = 0) => h * 60 + min;
const hours = { opens: "09:00", closes: "19:00", breakStart: "12:00", breakEnd: "13:00" };
const before = at("08:00", "2030-06-11");
const row = (start: string, end: string, extra: Partial<LineRow> = {}): LineRow => ({
  id: start,
  startsAt: at(start),
  endsAt: at(end),
  blockedUntil: at(end),
  status: "confirmed",
  serviceColor: "rosa",
  ...extra,
});
const line = (a: Partial<Parameters<typeof dayLine>[0]>) => dayLine({ date, rows: [], blocks: [], hours, now: before, ...a });

describe("dayLine", () => {
  it("livres pulam atendimento com intervalo, pausa e bloqueio", () => {
    const out = line({
      rows: [row("10:00", "11:00", { blockedUntil: at("11:15") })],
      blocks: [{ startsAt: at("15:00"), endsAt: at("16:00") }],
    });
    expect(out.gaps).toEqual([
      { start: m(9), end: m(10) },
      { start: m(11, 15), end: m(12) },
      { start: m(13), end: m(15) },
      { start: m(16), end: m(19) },
    ]);
    expect(out.window).toEqual({ start: m(9), end: m(19) });
  });

  it("hoje, o que já passou não é livre", () => {
    expect(line({ now: at("14:10") }).gaps).toEqual([{ start: m(14, 10), end: m(19) }]);
  });

  it("dia que já passou não tem horário livre", () => {
    expect(line({ now: at("08:00", "2030-06-13") }).gaps).toEqual([]);
  });

  it("bloqueio do dia inteiro zera os livres", () => {
    const out = line({ blocks: [{ startsAt: at("00:00"), endsAt: at("00:00", "2030-06-13") }] });
    expect(out.gaps).toEqual([]);
    expect(out.closed).toBe(false);
  });

  it("dia fechado com cliente às 20:00", () => {
    const out = line({ hours: null, rows: [row("20:00", "21:00")] });
    expect(out.closed).toBe(true);
    expect(out.gaps).toEqual([]);
    expect(out.window.start).toBeLessThanOrEqual(m(20));
    expect(out.window.end).toBeGreaterThanOrEqual(m(21));
    expect(out.items).toHaveLength(1);
  });

  it("falta não ocupa nem aparece; concluído fica marcado", () => {
    const out = line({ rows: [row("10:00", "11:00", { status: "no_show" }), row("14:00", "15:00", { status: "done" })] });
    expect(out.items.map((i) => [i.id, i.done])).toEqual([["14:00", true]]);
    expect(out.gaps[0]).toEqual({ start: m(9), end: m(12) });
  });

  it("cor vazia vira lav", () => {
    expect(line({ rows: [row("10:00", "11:00", { serviceColor: null })] }).items[0].color).toBe("lav");
  });
});

describe("trail", () => {
  const later = [{ startsAt: at("16:00") }, { startsAt: at("18:00") }];
  const gaps = [
    { start: m(13), end: m(14) },
    { start: m(15, 30), end: m(16) },
    { start: m(17), end: m(18) },
  ];
  const shape = (entries: ReturnType<typeof trail<{ startsAt: Date }>>) =>
    entries.map((e) => (e.kind === "free" ? ["free", e.gap.start] : ["appt", e.item.startsAt]));

  it("intercala os livres a partir do fim da próxima", () => {
    expect(shape(trail(later, gaps, at("15:30")))).toEqual([
      ["free", m(15, 30)],
      ["appt", at("16:00")],
      ["free", m(17)],
      ["appt", at("18:00")],
    ]);
  });

  it("depois do último cliente não lista livre; sem ninguém depois, lista", () => {
    const tail = [{ start: m(19), end: m(20) }];
    expect(shape(trail(later, tail, at("15:30")))).toEqual([["appt", at("16:00")], ["appt", at("18:00")]]);
    expect(shape(trail<{ startsAt: Date }>([], tail, at("15:30")))).toEqual([["free", m(19)]]);
  });
});

describe("textos de tempo", () => {
  it("leftLabel", () => {
    const now = at("10:00");
    expect(leftLabel(at("10:50"), now)).toBe("faltam 50 min");
    expect(leftLabel(at("10:01"), now)).toBe("falta 1 min");
    expect(leftLabel(at("11:05"), now)).toBe("faltam 1h05");
    expect(leftLabel(at("09:00"), now)).toBe("agora");
  });

  it("progressPct fica entre 0 e 100", () => {
    expect(progressPct(at("10:00"), at("11:00"), at("09:00"))).toBe(0);
    expect(progressPct(at("10:00"), at("11:00"), at("10:30"))).toBe(50);
    expect(progressPct(at("10:00"), at("11:00"), at("12:00"))).toBe(100);
  });

  it("shortDay", () => {
    expect(shortDay("2026-12-26")).toBe("Sáb 26");
  });
});
