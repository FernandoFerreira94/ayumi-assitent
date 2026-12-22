import { describe, expect, it } from "vitest";
import { depositLinkText } from "@/features/payments/scheduled-link";
import { unpaidWarningText } from "@/features/payments/unpaid-warning";

const startsAt = new Date("2026-12-23T13:00:00Z");
const now = new Date("2026-12-21T12:00:00Z");
const a = { service: "Gel", startsAt, cents: 2400, full: false };

describe("texto do link do sinal", () => {
  it("horário pendente: com o sinal pago, o horário fica confirmado", () => {
    expect(depositLinkText(a, { payUrl: "https://x/p/1" }, now)).toContain("Com ele pago, seu horário fica confirmado.");
  });
  it("horário já confirmado: não promete confirmar nem pede confirmação", () => {
    const t = depositLinkText({ ...a, confirmed: true }, { pixKey: "ana@pix.com" }, now);
    expect(t).toContain("Pix: ana@pix.com");
    expect(t).not.toMatch(/fica confirmado|confirme|confirmar/i);
    expect(t).toContain("continua confirmado");
  });
});

describe("aviso de sinal não pago (link vencido)", () => {
  const w = { client: "Ana Souza", cents: 2400, service: "Gel", startsAt };
  it("pendente: avisa que o horário pode ser liberado", () => {
    expect(unpaidWarningText(w, "https://x", now)).toContain("pode ser liberado");
  });
  it("confirmado: só lembra do sinal, sem ameaça de liberar", () => {
    const t = unpaidWarningText({ ...w, confirmed: true }, "https://x", now);
    expect(t).not.toMatch(/liberado/);
    expect(t).toContain("https://x");
  });
});
