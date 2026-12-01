import { describe, expect, it } from "vitest";
import { isEmailAllowed, parseAllowedEmails } from "@/lib/allowed-emails";

describe("lista de e-mails autorizados", () => {
  const raw = " Yumi@Gmail.com , outra@x.com ,";
  it("ignora maiúsculas e espaços", () => {
    expect(parseAllowedEmails(raw).size).toBe(2);
    expect(isEmailAllowed("yumi@gmail.com", raw)).toBe(true);
    expect(isEmailAllowed(" OUTRA@x.com ", raw)).toBe(true);
  });
  it("com lista preenchida, recusa quem não está nela e e-mail vazio", () => {
    expect(isEmailAllowed("intruso@x.com", raw)).toBe(false);
    expect(isEmailAllowed(null, raw)).toBe(false);
  });
  it("cadastro público: lista vazia ou ausente libera qualquer e-mail", () => {
    expect(isEmailAllowed("qualquer@x.com", "")).toBe(true);
    expect(isEmailAllowed("qualquer@x.com", " , ")).toBe(true);
    expect(isEmailAllowed("qualquer@x.com", undefined)).toBe(true);
    expect(isEmailAllowed(null, undefined)).toBe(false);
  });
});
