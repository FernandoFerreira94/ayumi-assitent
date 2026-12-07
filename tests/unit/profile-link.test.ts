import { describe, expect, it } from "vitest";
import {
  PROFILE_LINK_DAYS,
  PROFILE_MAX_TRIES,
  hourStart,
  isExpired,
  parseProfileInput,
  profileLine,
  shouldAskProfile,
} from "@/features/clients/profile-link-rules";

describe("shouldAskProfile", () => {
  const base = { on: true, hasBirthday: false, otherAppointments: 0, hasPhone: true };
  it("só no 1º agendamento de cliente sem aniversário, com a chave ligada", () => {
    expect(shouldAskProfile(base)).toBe(true);
    expect(shouldAskProfile({ ...base, on: false })).toBe(false);
    expect(shouldAskProfile({ ...base, hasBirthday: true })).toBe(false);
    expect(shouldAskProfile({ ...base, otherAppointments: 1 })).toBe(false);
    expect(shouldAskProfile({ ...base, hasPhone: false })).toBe(false);
  });
});

describe("profileLine", () => {
  it("convida e traz o link", () => {
    expect(profileLine("https://x.app/c/abc")).toBe(
      "Quer receber um mimo no seu aniversário? Complete aqui: https://x.app/c/abc",
    );
  });
});

describe("parseProfileInput", () => {
  it("aceita nome e dd/mm", () => {
    expect(parseProfileInput({ name: " Ana Souza ", birthday: "05/03" })).toEqual({
      ok: true,
      name: "Ana Souza",
      birthday: { day: 5, month: 3 },
    });
  });
  it("aniversário inválido ou vazio e nome curto = erro com o campo", () => {
    expect(parseProfileInput({ name: "Ana", birthday: "31/02" })).toEqual({ ok: false, field: "birthday" });
    expect(parseProfileInput({ name: "Ana", birthday: "" })).toEqual({ ok: false, field: "birthday" });
    expect(parseProfileInput({ name: "A", birthday: "05/03" })).toEqual({ ok: false, field: "name" });
    expect(parseProfileInput(null)).toEqual({ ok: false, field: "name" });
  });
});

describe("validade e freio", () => {
  it("60 dias; vence na hora marcada", () => {
    expect(PROFILE_LINK_DAYS).toBe(60);
    const exp = new Date("2031-03-05T12:00:00Z");
    expect(isExpired(exp, new Date("2031-03-05T11:59:59Z"))).toBe(false);
    expect(isExpired(exp, new Date("2031-03-05T12:00:00Z"))).toBe(true);
  });
  it("10 tentativas por hora; a hora é arredondada para baixo", () => {
    expect(PROFILE_MAX_TRIES).toBe(10);
    expect(hourStart(new Date("2031-03-05T12:34:56Z")).toISOString()).toBe("2031-03-05T12:00:00.000Z");
  });
});
