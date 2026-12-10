import { describe, expect, it } from "vitest";
import { checkPackageLinkAt, packageLinkShortcuts } from "@/features/payments/package-link-schedule";
import type { Day } from "@/features/hours/slots";

const open = (opens: string, closes = "19:00", extra: Partial<NonNullable<Day>> = {}): Day => ({ opens, closes, ...extra });
const week = (d: Day): Day[] => [null, d, d, d, d, d, d]; // dom fechado, seg–sáb igual

// 2026-12-09 é quarta; 12:00 BRT
const NOW_D = new Date("2026-12-09T12:00:00-03:00");
const NOW = NOW_D.getTime();

describe("packageLinkShortcuts", () => {
  it("amanhã às 9h no caso padrão", () => {
    expect(packageLinkShortcuts(week(open("09:00")), "2026-12-09", null, NOW_D)).toEqual([
      { key: "tomorrow", date: "2026-12-10", time: "09:00", label: "Amanhã 9h" },
    ]);
  });

  it("amanhã fechado: primeiro dia aberto, rótulo com o dia da semana", () => {
    // hoje sábado 2026-12-12, amanhã domingo fechado -> segunda
    expect(packageLinkShortcuts(week(open("09:00")), "2026-12-12", null, NOW_D)).toEqual([
      { key: "tomorrow", date: "2026-12-14", time: "09:00", label: "Seg 9h" },
    ]);
  });

  it("abre depois das 9h: usa a abertura", () => {
    expect(packageLinkShortcuts(week(open("10:00")), "2026-12-09", null, NOW_D)[0]).toMatchObject({
      time: "10:00",
      label: "Amanhã 10h",
    });
  });

  it("abertura com minutos em outro dia", () => {
    expect(packageLinkShortcuts(week(open("10:30")), "2026-12-12", null, NOW_D)[0]).toMatchObject({
      date: "2026-12-14",
      label: "Seg 10h30",
    });
  });

  it("amanhã abre às 10h e os outros dias às 9h: rótulo Amanhã 10h", () => {
    const h: Day[] = [null, open("09:00"), open("09:00"), open("09:00"), open("10:00"), open("09:00"), open("09:00")];
    expect(packageLinkShortcuts(h, "2026-12-09", null, NOW_D)[0].label).toBe("Amanhã 10h");
  });

  it("9h dentro da pausa (pausa na abertura): pula para o fim da pausa", () => {
    const h = week(open("09:00", "19:00", { breakStart: "09:00", breakEnd: "10:00" }));
    expect(packageLinkShortcuts(h, "2026-12-09", null, NOW_D)).toEqual([
      { key: "tomorrow", date: "2026-12-10", time: "10:00", label: "Amanhã 10h" },
    ]);
    expect(checkPackageLinkAt(h, "2026-12-10", "10:00", NOW)).toBeInstanceOf(Date);
  });

  it("sessão amanhã cedo, a menos de 15 min: sem atalho da sessão", () => {
    const h = week(open("09:00"));
    const now = new Date("2026-12-10T08:50:00-03:00"); // abre 09:00 = daqui a 10 min
    expect(packageLinkShortcuts(h, "2026-12-10", "2026-12-10", now).map((x) => x.key)).toEqual(["tomorrow"]);
  });

  it("sessão hoje com a abertura já no passado: sem atalho da sessão", () => {
    const h = week(open("09:00"));
    expect(packageLinkShortcuts(h, "2026-12-09", "2026-12-09", NOW_D).map((x) => x.key)).toEqual(["tomorrow"]);
  });

  it("sessão em dia fechado: sem atalho da sessão", () => {
    expect(packageLinkShortcuts(week(open("09:00")), "2026-12-09", "2026-12-13", NOW_D).map((x) => x.key)).toEqual([
      "tomorrow",
    ]);
  });

  it("sessão com pausa na abertura usa o fim da pausa", () => {
    const h = week(open("09:00", "19:00", { breakStart: "09:00", breakEnd: "10:00" }));
    expect(packageLinkShortcuts(h, "2026-12-09", "2026-12-16", NOW_D)[1]).toMatchObject({ time: "10:00" });
  });

  it("sessão marcada gera o segundo atalho na abertura do dia", () => {
    const r = packageLinkShortcuts(week(open("10:00")), "2026-12-09", "2026-12-16", NOW_D);
    expect(r[1]).toEqual({ key: "first_session", date: "2026-12-16", time: "10:00", label: "Na 1ª sessão" });
  });

  it("sem dia aberto, sem atalho de amanhã", () => {
    expect(packageLinkShortcuts(week(null), "2026-12-09", null, NOW_D)).toEqual([]);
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
  it("exatamente 15 min de antecedência vale", () => {
    const now = new Date("2026-12-10T09:45:00-03:00").getTime();
    expect(checkPackageLinkAt(h, "2026-12-10", "10:00", now)).toBeInstanceOf(Date);
    expect(checkPackageLinkAt(h, "2026-12-10", "10:00", now + 1)).toBe("too_soon");
  });
  it("horário igual ao fechamento: closed", () => {
    expect(checkPackageLinkAt(h, "2026-12-10", "19:00", NOW)).toBe("closed");
  });
  it("data ou hora inválida", () => {
    expect(checkPackageLinkAt(h, "2026-02-30", "10:00", NOW)).toBe("invalid");
    expect(checkPackageLinkAt(h, "2026-12-10", "25:00", NOW)).toBe("invalid");
  });
});
