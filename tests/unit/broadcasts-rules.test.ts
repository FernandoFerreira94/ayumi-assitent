import { describe, expect, it } from "vitest";
import {
  OPT_OUT_FOOTER,
  exclusionReason,
  isSendWindow,
  monthlyQuota,
  quotaView,
  renderPromo,
  validateBody,
} from "@/features/broadcasts/rules";

const base = { phoneE164: "+5511900001111", anonymizedAt: null, optedOutAt: null, promoConsentAt: new Date() };

describe("Divulgação: regras", () => {
  it("valida o corpo (1 a 600 caracteres, sem espaço nas pontas)", () => {
    expect(validateBody("  Oi  ")).toBe("Oi");
    expect(validateBody("   ")).toBeNull();
    expect(validateBody("a".repeat(601))).toBeNull();
    expect(validateBody("a".repeat(600))).not.toBeNull();
  });

  it("monta a mensagem com o primeiro nome e o rodapé SAIR", () => {
    const t = renderPromo("Oi, {nome}! 15% hoje.", "Ana Souza");
    expect(t).toBe(`Oi, Ana! 15% hoje.\n\n${OPT_OUT_FOOTER}`);
  });

  it("sem nome, tira o {nome} e a vírgula", () => {
    expect(renderPromo("Oi, {nome}! Promo.", null)).toBe(`Oi! Promo.\n\n${OPT_OUT_FOOTER}`);
  });

  it("explica por que a cliente não entra, na ordem do mais forte", () => {
    expect(exclusionReason(base)).toBeNull();
    expect(exclusionReason({ ...base, promoConsentAt: null })).toBe("no_consent");
    expect(exclusionReason({ ...base, optedOutAt: new Date() })).toBe("opted_out");
    expect(exclusionReason({ ...base, phoneE164: null })).toBe("no_phone");
    expect(exclusionReason({ ...base, phoneE164: "anon:x" })).toBe("no_phone");
    expect(exclusionReason({ ...base, anonymizedAt: new Date() })).toBe("anonymized");
  });

  it("franquia: 400 por profissional e conta do que resta", () => {
    expect(monthlyQuota(3)).toBe(1200);
    expect(monthlyQuota(0)).toBe(400);
    expect(quotaView(400, 390, 10)).toMatchObject({ remaining: 10, fits: true });
    expect(quotaView(400, 390, 11)).toMatchObject({ remaining: 10, fits: false });
    expect(quotaView(400, 500, 1)).toMatchObject({ remaining: 0, fits: false });
  });

  it("no saldo único cada promoção pesa 10", () => {
    expect(quotaView(1200, 500, 70, 10)).toMatchObject({ remaining: 700, count: 70, fits: true });
    expect(quotaView(1200, 500, 71, 10).fits).toBe(false);
  });

  it("janela de envio: seg a sáb, 9h às 18h de Brasília", () => {
    // 2026-12-07 é segunda; 12:00Z = 9h em Brasília
    expect(isSendWindow(new Date("2026-12-07T12:00:00Z"))).toBe(true);
    expect(isSendWindow(new Date("2026-12-07T11:59:00Z"))).toBe(false);
    expect(isSendWindow(new Date("2026-12-07T20:59:00Z"))).toBe(true);
    expect(isSendWindow(new Date("2026-12-07T21:00:00Z"))).toBe(false);
    expect(isSendWindow(new Date("2026-12-12T15:00:00Z"))).toBe(true); // sábado
    expect(isSendWindow(new Date("2026-12-13T15:00:00Z"))).toBe(false); // domingo
  });
});
