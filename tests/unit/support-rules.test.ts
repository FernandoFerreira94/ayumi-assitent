import { describe, expect, it } from "vitest";
import {
  isNoticeLive,
  noticeEndsAt,
  noticeInput,
  preview,
  supportBody,
} from "@/features/support/rules";

const now = new Date("2026-11-16T15:00:00Z");

describe("suporte: regras", () => {
  it("limpa o texto e recusa vazio ou longo demais", () => {
    expect(supportBody.parse("  oi\r\n\r\n\r\n\r\ntudo bem?  ")).toBe("oi\n\ntudo bem?");
    expect(supportBody.safeParse("   \n ").success).toBe(false);
    expect(supportBody.safeParse("a".repeat(2001)).success).toBe(false);
  });

  it("prévia em uma linha, cortada na palavra", () => {
    expect(preview("oi\n\ntudo  bem")).toBe("oi tudo bem");
    expect(preview("palavra ".repeat(20), 30)).toBe("palavra palavra palavra…");
  });
});

describe("avisos do dono: regras", () => {
  it("valida o formulário", () => {
    expect(noticeInput.parse({ title: " Manutenção ", body: "Hoje 23h", tone: "important", days: "7" })).toEqual({
      title: "Manutenção",
      body: "Hoje 23h",
      tone: "important",
      days: 7,
    });
    expect(noticeInput.parse({ title: "a", body: "b", days: "" }).days).toBe("");
    expect(noticeInput.safeParse({ title: "", body: "b" }).success).toBe(false);
    expect(noticeInput.safeParse({ title: "a", body: "b", days: "90" }).success).toBe(false);
    expect(noticeInput.safeParse({ title: "a", body: "b", tone: "urgente" }).success).toBe(false);
  });

  it("no ar até encerrar ou vencer", () => {
    expect(isNoticeLive({ endsAt: null, endedAt: null }, now)).toBe(true);
    expect(isNoticeLive({ endsAt: new Date(now.getTime() + 1), endedAt: null }, now)).toBe(true);
    expect(isNoticeLive({ endsAt: now, endedAt: null }, now)).toBe(false);
    expect(isNoticeLive({ endsAt: null, endedAt: now }, now)).toBe(false);
    expect(noticeEndsAt(3, now)?.toISOString()).toBe("2026-11-19T15:00:00.000Z");
    expect(noticeEndsAt("", now)).toBeNull();
  });
});
