import { describe, expect, it } from "vitest";
import { depositDueText, isDepositDue } from "@/features/reminders/text";
import { previewFor } from "@/features/reminders/preview";

const start = new Date("2026-11-11T10:30:00Z"); // 07:30 em São Paulo
const eve = new Date("2026-11-10T15:00:00Z");
const a = { client: "Maria Silva", service: "Esmaltação", startsAt: start };
/** formatBRL usa espaço não separável depois do R$ */
const sp = (s: string) => s.replace(/\u00a0/g, " ");

describe("aviso de sinal pendente (no lugar do lembrete)", () => {
  it("diz que está só reservado, quanto falta e manda o link novo, sem 'Passando para lembrar' e sem pedir confirmação", () => {
    const t = depositDueText({ ...a, deposit: { cents: 3000, payUrl: "https://app.teste/p/abc" } }, eve);
    expect(sp(t)).toBe(
      [
        "Oi! Seu horário de Esmaltação amanhã às 07:30 está reservado, mas ainda não foi confirmado: falta o sinal de R$ 30,00.",
        "Sem o sinal, o horário pode ser liberado para outra pessoa.",
        "",
        "Pague por Pix ou cartão: https://app.teste/p/abc",
        "O horário confirma sozinho quando o pagamento cair.",
      ].join("\n"),
    );
    expect(t).not.toMatch(/Passando para lembrar|Pode me confirmar|Se precisar remarcar/);
  });
  it("sem Mercado Pago vai a chave Pix e o pedido do comprovante; sem chave, avisa que manda como pagar", () => {
    expect(depositDueText({ ...a, deposit: { cents: 3000, pixKey: "salao@pix.com" } }, eve)).toMatch(
      /\n\nPix: salao@pix\.com\nDepois é só mandar o comprovante por aqui\.$/,
    );
    const none = depositDueText({ ...a, deposit: { cents: 3000 } }, eve);
    expect(none).not.toContain("Já te passo");
    expect(none.endsWith("\n")).toBe(false);
  });
  it("texto da dona com {nome} e {sinal}; o como pagar continua automático", () => {
    const t = depositDueText({ ...a, deposit: { cents: 4550, payUrl: "L" } }, eve, {
      template: "{nome}, falta {sinal} para garantir {dia} às {hora}.",
    });
    expect(sp(t)).toBe(
      "Maria, falta R$ 45,50 para garantir amanhã às 07:30.\n\nPague por Pix ou cartão: L\nO horário confirma sozinho quando o pagamento cair.",
    );
  });
  it("só vale com sinal faltando e horário não confirmado", () => {
    expect(isDepositDue({ deposit: { cents: 3000 } }, false)).toBe(true);
    expect(isDepositDue({ deposit: { cents: 3000 } }, true)).toBe(false);
    expect(isDepositDue({ deposit: null }, false)).toBe(false);
    expect(isDepositDue({ deposit: { cents: 0 } }, false)).toBe(false);
  });
  it("prévia da Central mostra o link como '(link do pagamento)'", () => {
    const p = previewFor("deposit", "Falta {sinal}.", {}, false);
    expect(sp(p)).toBe(
      "Falta R$ 36,00.\n\nPague por Pix ou cartão: (link do pagamento)\nO horário confirma sozinho quando o pagamento cair.",
    );
  });
});

describe("aviso de sinal em horário já confirmado", () => {
  it("não diz que falta confirmar nem ameaça liberar o horário; manda como pagar", () => {
    const t = depositDueText({ ...a, confirmed: true, deposit: { cents: 3000, pixKey: "salao@pix.com" } }, eve);
    expect(sp(t)).toBe(
      [
        "Oi! Seu horário de Esmaltação amanhã às 07:30 está confirmado. Falta só o sinal de R$ 30,00.",
        "",
        "Pix: salao@pix.com",
        "Depois é só mandar o comprovante por aqui.",
      ].join("\n"),
    );
    expect(t).not.toMatch(/reservado|não foi confirmado|liberado/);
  });
  it("pedido que cobre o total diz pagamento, e o texto da dona sobre reserva não é usado", () => {
    const t = depositDueText({ ...a, confirmed: true, deposit: { cents: 8000, payUrl: "L", full: true } }, eve, {
      template: "Reservado, falta {sinal}. Sem pagar, liberamos.",
    });
    expect(sp(t)).toContain("Falta só o pagamento de R$ 80,00.");
    expect(t).not.toMatch(/Reservado|liberamos/);
  });
});
