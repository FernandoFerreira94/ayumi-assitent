import { describe, expect, it } from "vitest";
import { checkPackageLinkAt, packageLinkShortcuts } from "@/features/payments/package-link-schedule";
import type { Day } from "@/features/hours/slots";

const open = (opens: string, closes = "19:00", extra: Partial<NonNullable<Day>> = {}): Day => ({ opens, closes, ...extra });
const week = (d: Day): Day[] => [null, d, d, d, d, d, d]; // dom fechado, seg–sáb igual

// 2026-12-09 é quarta; 12:00 BRT
const NOW = new Date("2026-12-09T12:00:00-03:00").getTime();

describe("packageLinkShortcuts", () => {
  it("amanhã às 9h no caso padrão", () => {
    expect(packageLinkShortcuts(week(open("09:00")), "2026-12-09", null)).toEqual([
      { key: "tomorrow", date: "2026-12-10", time: "09:00", label: "Amanhã 9h" },
    ]);
  });

  it("amanhã fechado: primeiro dia aberto, rótulo com o dia da semana", () => {
    // hoje sábado 2026-12-12, amanhã domingo fechado -> segunda
    expect(packageLinkShortcuts(week(open("09:00")), "2026-12-12", null)).toEqual([
      { key: "tomorrow", date: "2026-12-14", time: "09:00", label: "Seg 9h" },
    ]);
  });

  it("abre depois das 9h: usa a abertura", () => {
    expect(packageLinkShortcuts(week(open("10:00")), "2026-12-09", null)[0]).toMatchObject({
      time: "10:00",
      label: "Amanhã 10h",
    });
  });

  it("abertura com minutos em outro dia", () => {
    expect(packageLinkShortcuts(week(open("10:30")), "2026-12-12", null)[0]).toMatchObject({
      date: "2026-12-14",
      label: "Seg 10h30",
    });
  });

  it("dia que abre depois do dia seguinte: rótulo com o dia da semana", () => {
    // quinta abre às 10h; hoje quarta, amanhã é quinta -> "Amanhã 10h"
    const h: Day[] = [null, open("09:00"), open("09:00"), open("09:00"), open("10:00"), open("09:00"), open("09:00")];
    expect(packageLinkShortcuts(h, "2026-12-09", null)[0].label).toBe("Amanhã 10h");
  });

  it("sessão marcada gera o segundo atalho na abertura do dia", () => {
    const r = packageLinkShortcuts(week(open("10:00")), "2026-12-09", "2026-12-16");
    expect(r[1]).toEqual({ key: "first_session", date: "2026-12-16", time: "10:00", label: "Na 1ª sessão" });
  });

  it("sem dia aberto, sem atalho de amanhã", () => {
    expect(packageLinkShortcuts(week(null), "2026-12-09", null)).toEqual([]);
  });
});

describe("checkPackageLinkAt", () => {
  const h = week(open("09:00", "19:00", { breakStart: "12:00", breakEnd: "13:00" }));
  it("dentro do expediente devolve o instante", () => {
    expect(checkPackageLinkAt(h, "2026-12-10", "10:00", NOW)).toEqual(new Date("2026-12-10T10:00:00-03:00"));
  });
  it("fora do expediente: closed", () => {
    expect(checkPackageLinkAt(h, "2026-12-10", "22:00", NOW)).toBe("closed");
    expect(checkPackageLinkAt(h, "2026-12-10", "08:00", NOW)).toBe("closed");
    expect(checkPackageLinkAt(h, "2026-12-13", "10:00", NOW)).toBe("closed"); // domingo
  });
  it("intervalo de almoço: closed", () => {
    expect(checkPackageLinkAt(h, "2026-12-10", "12:30", NOW)).toBe("closed");
  });
  it("menos de 15 min: too_soon", () => {
    const now = new Date("2026-12-10T10:00:00-03:00").getTime();
    expect(checkPackageLinkAt(h, "2026-12-10", "10:05", now)).toBe("too_soon");
  });
  it("data ou hora inválida", () => {
    expect(checkPackageLinkAt(h, "2026-02-30", "10:00", NOW)).toBe("invalid");
    expect(checkPackageLinkAt(h, "2026-12-10", "25:00", NOW)).toBe("invalid");
  });
});
