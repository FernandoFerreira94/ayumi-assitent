import { describe, expect, it } from "vitest";
import { checkForm, isNo, isYes, needsYes, type Form } from "@/features/comandos-dono/rules";

const form = (f: Partial<Form> = {}): Form => ({
  nome: "Maria Júlia", telefone: "12 98888-7777", email: null, nota: null, dias: 30, boas_vindas: true, ...f,
});
const written = ["bubbly uma lead chamada Maria Júlia do telefone 12 98888-7777, dei 1 mes"];

describe("sim e não", () => {
  it("aceita só confirmações curtas", () => {
    expect(["sim", "Sim!", "pode", "pode fazer", "isso", "ok", "👍", "Pode sim"].every(isYes)).toBe(true);
    expect(["sim, mas 15 dias", "sim?", "não", "acho que sim", ""].some(isYes)).toBe(false);
    expect(["não", "nao", "Cancela", "deixa"].every(isNo)).toBe(true);
    expect(isNo("não, são 15 dias")).toBe(false);
  });
});

describe("conferência do formulário", () => {
  it("monta o pedido do exemplo", () => {
    expect(checkForm(form(), written)).toEqual({
      ok: true,
      order: { lead: { name: "Maria Júlia", phone: "+5512988887777", email: null, note: null }, days: 30, welcome: true },
    });
  });
  const ask = (f: Partial<Form>, texts = written) => {
    const r = checkForm(form(f), texts);
    return r.ok ? null : r.ask;
  };
  it("telefone incompleto ou que o dono não escreveu não passa", () => {
    expect(ask({ telefone: "129999999" })).toBe("O telefone parece incompleto. Me manda com DDD?");
    expect(ask({ telefone: "12 97777-6666" })).toBe("O telefone parece incompleto. Me manda com DDD?");
  });
  it("e-mail que o dono não escreveu não passa", () => {
    expect(ask({ email: "a@ex.com" })).toBe("Qual é o e-mail certinho?");
    expect(ask({ email: "A@ex.com" }, [...written, "o email é a@EX.com"])).toBeNull();
  });
  it("pede o que falta, uma coisa por vez", () => {
    expect(ask({ nome: null })).toBe("Qual é o nome da pessoa?");
    expect(ask({ telefone: null, boas_vindas: false })).toBe("Qual é o telefone ou o e-mail?");
    for (const dias of [0, 91, 1.5]) expect(ask({ dias })).toBe("Consigo liberar de 1 a 90 dias. Quantos você quer?");
    expect(ask({ telefone: null, email: "a@ex.com" }, ["a@ex.com Maria Júlia"])).toBe(
      "Para mandar a mensagem, preciso do telefone com DDD. Qual é?",
    );
  });
  it("só salvar não pede sim; dias ou mensagem pedem", () => {
    const order = (f: Partial<Form>) => {
      const r = checkForm(form(f), written);
      if (!r.ok) throw new Error(r.ask);
      return r.order;
    };
    expect(needsYes(order({ dias: null, boas_vindas: false }))).toBe(false);
    expect(needsYes(order({ dias: null }))).toBe(true);
    expect(needsYes(order({ boas_vindas: false }))).toBe(true);
  });
});
