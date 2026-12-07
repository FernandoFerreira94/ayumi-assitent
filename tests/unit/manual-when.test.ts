import { describe, expect, it } from "vitest";
import { firstReminderAt, whenLabel } from "@/features/messaging/manual-when";

// 03/12/2026 15:00 em Brasília (18:00 UTC)
const now = new Date("2026-12-03T18:00:00Z");

describe("whenLabel", () => {
  it("hoje, amanhã, ontem e outro dia", () => {
    expect(whenLabel(new Date("2026-12-03T17:32:00Z"), now)).toBe("hoje às 14:32");
    expect(whenLabel(new Date("2026-12-04T13:00:00Z"), now)).toBe("amanhã às 10:00");
    expect(whenLabel(new Date("2026-12-02T21:00:00Z"), now)).toBe("ontem às 18:00");
    expect(whenLabel(new Date("2026-12-10T13:00:00Z"), now)).toBe("10/12 às 10:00");
  });
});

describe("firstReminderAt", () => {
  const t = { first: true, hours: 24 };
  it("24 h antes do horário", () => {
    const starts = new Date("2026-12-06T13:00:00Z");
    expect(firstReminderAt(starts, now, t)?.toISOString()).toBe("2026-12-05T13:00:00.000Z");
  });
  it("já dentro da janela: sai na próxima rodada", () => {
    const starts = new Date("2026-12-04T13:00:00Z");
    expect(firstReminderAt(starts, now, t)?.getTime()).toBe(now.getTime());
  });
  it("em cima da hora ou desligado: não sai sozinho", () => {
    expect(firstReminderAt(new Date("2026-12-03T19:30:00Z"), now, t)).toBeNull();
    expect(firstReminderAt(new Date("2026-12-06T13:00:00Z"), now, { first: false, hours: 24 })).toBeNull();
  });
});
