import { describe, expect, it } from "vitest";
import { mayRingNow, UNDO_SETTLE_MS } from "@/features/appointment-history/push-rules";

const at = (iso: string) => new Date(`${iso}:00-03:00`);

describe("mayRingNow (Brasília)", () => {
  it("espera 20 s pelo desfazer", () => {
    expect(UNDO_SETTLE_MS).toBe(20_000);
  });

  it.each([
    ["15h, fora do silêncio", "2026-12-23T15:00", "2026-12-30T10:00", true],
    ["23h, horário amanhã 8h", "2026-12-23T23:00", "2026-12-24T08:00", true],
    ["23h, horário amanhã 9h", "2026-12-23T23:00", "2026-12-24T09:00", false],
    ["23h, horário depois de amanhã 8h", "2026-12-23T23:00", "2026-12-25T08:00", false],
    ["2h, horário hoje 8h30", "2026-12-24T02:00", "2026-12-24T08:30", true],
    ["6h", "2026-12-24T06:00", "2026-12-24T15:00", true],
  ])("%s", (_, now, start, rings) => {
    expect(mayRingNow(at(now), [at(start)])).toBe(rings);
  });

  it("basta um dos horários ser cedo (antes ou depois da mudança)", () => {
    expect(mayRingNow(at("2026-12-23T23:00"), [at("2026-12-24T15:00"), at("2026-12-24T08:00")])).toBe(true);
  });
});
