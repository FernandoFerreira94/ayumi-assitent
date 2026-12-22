import { describe, expect, it } from "vitest";
import {
  hashInviteCode,
  hashInviteToken,
  inviteCodeEmail,
  inviteCodeMessage,
  inviteEmail,
  inviteErrorCode,
  inviteExpiresAt,
  inviteMessage,
  inviteState,
  inviteUrl,
  inviteWhatsappUrl,
  isInviteCode,
  isInviteToken,
  maskEmail,
  maskPhone,
  newInviteCode,
  newInviteToken,
} from "@/features/team/invite";
import { ERROR_MESSAGES } from "@/lib/errors";

const now = new Date("2030-01-10T12:00:00Z");

describe("convite: regras puras", () => {
  it("vale 48 horas", () => {
    expect(inviteExpiresAt(now).toISOString()).toBe("2030-01-12T12:00:00.000Z");
  });

  it("estado: válido, usado, expirado e inexistente", () => {
    const future = new Date("2030-01-11T00:00:00Z");
    expect(inviteState({ expiresAt: future, usedAt: null }, now)).toBe("valid");
    expect(inviteState({ expiresAt: future, usedAt: now }, now)).toBe("used");
    expect(inviteState({ expiresAt: new Date("2030-01-09T00:00:00Z"), usedAt: null }, now)).toBe("expired");
    expect(inviteState({ expiresAt: now, usedAt: null }, now)).toBe("expired");
    expect(inviteState(null, now)).toBe("invalid");
  });

  it("estados ruins viram erro do catálogo em português", () => {
    expect(inviteErrorCode("valid")).toBeNull();
    for (const s of ["invalid", "expired", "used", "locked"] as const) {
      const code = inviteErrorCode(s)!;
      expect(ERROR_MESSAGES[code]).toBeTruthy();
    }
  });

  it("token tem o formato esperado e o hash não revela o token", () => {
    const t = newInviteToken();
    expect(isInviteToken(t)).toBe(true);
    expect(isInviteToken("curto")).toBe(false);
    expect(hashInviteToken(t)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashInviteToken(t)).not.toContain(t);
  });

  it("link e mensagem do WhatsApp", () => {
    const link = inviteUrl("https://app.x.com/", "abc");
    expect(link).toBe("https://app.x.com/convite/abc");
    const msg = inviteMessage(link, "Studio Lu", "Ana Souza");
    expect(msg).toContain("Oi, Ana!");
    expect(msg).toContain(link);
    expect(inviteMessage(link, "Studio Lu")).toContain("Oi!");
    expect(inviteWhatsappUrl(msg)).toMatch(/^https:\/\/wa\.me\/\?text=/);
  });

  it("com profissão e e-mail usa o texto do convite automático", () => {
    expect(inviteMessage("https://x/convite/abc", "Studio Lu", "Ana Souza", { profession: "Manicure", email: "ana@x.com" })).toBe(
      "Oi, Ana! 💜\nO *Studio Lu* te convidou para a equipe no Bubbly, como *Manicure*.\n\nEntre com o e-mail *ana@x.com*:\nhttps://x/convite/abc\n\nO convite vale 48 horas.\nNa hora de entrar, a Bubbly manda um código para este contato.",
    );
  });

  it("código tem 6 dígitos", () => {
    for (let i = 0; i < 200; i++) expect(newInviteCode()).toMatch(/^\d{6}$/);
    expect(isInviteCode("123456")).toBe(true);
    expect(isInviteCode("012345")).toBe(true);
    expect(isInviteCode("12345")).toBe(false);
    expect(isInviteCode("12a456")).toBe(false);
  });

  it("hash do código depende do token", () => {
    expect(hashInviteCode("tokA", "123456")).not.toBe(hashInviteCode("tokB", "123456"));
    expect(hashInviteCode("tokA", "123456")).toBe(hashInviteCode("tokA", "123456"));
    expect(hashInviteCode("tokA", "123456")).toMatch(/^[0-9a-f]{64}$/);
  });

  it("mascara contato", () => {
    expect(maskPhone("+5511987651234")).toBe("(11) •••••-1234");
    expect(maskEmail("bia.souza@gmail.com")).toBe("b•••@gmail.com");
  });

  it("estado travado vem depois de usado e antes de expirado", () => {
    const exp = new Date("2030-01-11T12:00:00Z");
    expect(inviteState({ expiresAt: exp, usedAt: null, lockedAt: now }, now)).toBe("locked");
    expect(inviteState({ expiresAt: exp, usedAt: now, lockedAt: now }, now)).toBe("used");
    expect(inviteState({ expiresAt: new Date("2030-01-09T00:00:00Z"), usedAt: null, lockedAt: now }, now)).toBe("locked");
  });

  it("mensagem fala em 48 horas e no código", () => {
    const m = inviteMessage("https://x/convite/t", "Studio Lua", "Bia Souza", { profession: "Manicure", email: "bia@x.com" });
    expect(m).toContain("48 horas");
    expect(m).toContain("código");
    expect(inviteMessage("https://x/convite/t", "Studio Lua")).toContain("vale 48 horas");
  });

  it("e-mail do convite e do código", () => {
    const mail = inviteEmail({ link: "https://x/convite/t", salon: "Studio Lua", name: "Bia Souza", profession: "Manicure" });
    expect(mail.subject).toBe("Convite para a equipe do Studio Lua no Bubbly");
    expect(mail.text).toContain("https://x/convite/t");
    expect(mail.html).toContain("https://x/convite/t");
    expect(inviteCodeMessage("123456", "Studio Lua")).toBe(
      "Seu código para entrar na equipe do *Studio Lua* no Bubbly: *123456*\n\nVale 10 minutos. Não passe para ninguém.",
    );
    const c = inviteCodeEmail("123456", "Studio Lua");
    expect(c.subject).toBe("Seu código: 123456");
    expect(c.text).toContain("123456");
  });

  it("erros novos do código existem no catálogo", () => {
    for (const k of ["INVITE_LOCKED", "INVITE_CODE_WRONG", "INVITE_CODE_EXPIRED", "INVITE_CODE_REQUIRED", "INVITE_CODE_WAIT", "INVITE_CODE_LIMIT", "INVITE_CODE_SEND_FAILED"] as const)
      expect(ERROR_MESSAGES[k]).toBeTruthy();
  });
});
