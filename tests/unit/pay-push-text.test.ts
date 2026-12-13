import { describe, expect, it } from "vitest";

describe("payPush", () => {
  it("sem forma de pagar: pede para cadastrar a chave Pix", async () => {
    const { payPush } = await import("@/features/messaging/pay-state");
    const p = payPush("PAY_NO_WAY", "Maria", "qua às 14h");
    expect(p.title).toContain("Cadastre");
    expect(p.body).toContain("Maria");
    expect(p.body).toContain("chave Pix");
  });
  it("WhatsApp desconectado pede para reconectar", async () => {
    const { payPush } = await import("@/features/messaging/pay-state");
    expect(payPush("WHATSAPP_OFFLINE", "Maria", "qua").body).toContain("Reconecte");
  });
  it("número recusado pede para conferir o telefone", async () => {
    const { payPush } = await import("@/features/messaging/pay-state");
    expect(payPush("WHATSAPP_INVALID_NUMBER", "Maria", "qua").body).toContain("telefone");
  });
  it("outra causa: avisa que tentou 3 vezes e manda pelo cartão", async () => {
    const { payPush } = await import("@/features/messaging/pay-state");
    const p = payPush(undefined, "Maria", "qua");
    expect(p.body).toContain("3 vezes");
    expect(p.body).toContain("cartão do horário");
  });
});
