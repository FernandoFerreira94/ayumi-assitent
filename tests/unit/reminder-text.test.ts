import { describe, expect, it } from "vitest";
import { reminderText } from "@/features/reminders/core";
import { repeatsDayWord, secondReminderText } from "@/features/reminders/text";

const start = new Date("2026-11-11T17:30:00Z"); // 14:30 em São Paulo
const eve = new Date("2026-11-10T15:00:00Z");
describe("texto do lembrete", () => {
  it("diz amanhã, sem o nome no texto padrão, e dá as opções 1, 2 e 3", () => {
    const t = reminderText({ client: "Maria Silva", service: "Gel", startsAt: start }, eve);
    expect(t.split("\n")[0]).toBe(
      "Oi! Passando para lembrar do seu horário de Gel amanhã às 14:30 😊 Pode me confirmar?",
    );
    expect(t).toContain("1 - Confirmado\n2 - Reagendar\n3 - Cancelar");
  });
  it("quem já confirmou recebe o mesmo texto com o fim do app, sem pedir confirmação de novo", () => {
    const a = { client: "Bia", service: "Gel", startsAt: start };
    expect(reminderText(a, eve, {}, true)).toBe(
      "Oi! Passando para lembrar do seu horário de Gel amanhã às 14:30 😊 Te espero com carinho! 💜",
    );
    // Texto da dona vale para todas: quem já confirmou recebe só o texto dela, sem a despedida do app
    expect(reminderText(a, eve, { template: "Até {hora}!" }, true)).toBe("Até 14:30!");
    expect(reminderText(a, eve, { template: "Até {hora}!" })).toMatch(/^Até 14:30! Pode me confirmar\?\n/);
  });
  it("texto salvo antes da troca, com 'Pode me confirmar?' no fim, não repete a pergunta e não muda no banco", () => {
    const a = { client: "Bia", service: "Gel", startsAt: start };
    const old = "Oi {nome}! Amanhã tem {servico} às {hora} 💅 Pode me confirmar?";
    const ask = reminderText(a, eve, { template: old });
    expect(ask.split("\n")[0]).toBe("Oi Bia! Amanhã tem Gel às 14:30 💅 Pode me confirmar?");
    expect(ask.match(/Pode me confirmar/g)).toHaveLength(1);
    expect(reminderText(a, eve, { template: old }, true)).toBe("Oi Bia! Amanhã tem Gel às 14:30 💅");
  });
  it("texto que já pergunta ou já se despede não ganha o fim repetido", () => {
    const a = { client: "Bia", service: "Gel", startsAt: start };
    expect(reminderText(a, eve, { template: "Confirma {hora}?" }).split("\n")[0]).toBe("Confirma 14:30?");
    expect(reminderText(a, eve, { template: "Até {hora}. Te espero com carinho!" }, true)).toBe(
      "Até 14:30. Te espero com carinho!",
    );
  });
  it("texto da dona com despedida própria não ganha a do app (caso de 30/11)", () => {
    const a = { client: "Isa", service: "Blindagem", startsAt: start };
    const tpl = "Olá! Seu horário de {servico} é {dia} às {hora}🤍\nTe espero!";
    expect(secondReminderText(a, new Date("2026-11-11T11:00:00Z"), { template: tpl }, true)).toBe(
      "Olá! Seu horário de Blindagem é hoje às 14:30🤍\nTe espero!",
    );
    // Quem não confirmou continua recebendo a pergunta e as opções
    const ask = secondReminderText(a, new Date("2026-11-11T11:00:00Z"), { template: tpl });
    expect(ask).toContain("Te espero!\nPode me confirmar?\n");
    expect(ask.endsWith("3 - Cancelar")).toBe(true);
    // Sinal pendente com texto da dona: também sem a despedida do app
    expect(reminderText({ ...a, deposit: { cents: 3000 } }, eve, { template: "Até {hora}!" })).toBe("Até 14:30!");
  });
  it("avisa quando o texto escreve hoje/amanhã junto do {dia}", () => {
    expect(repeatsDayWord("Seu horário é hoje: {dia} às {hora}")).toBe(true);
    expect(repeatsDayWord("Amanhã tem {servico} {dia}")).toBe(true);
    expect(repeatsDayWord("Seu horário é {dia} às {hora}")).toBe(false);
    expect(repeatsDayWord("Hoje tem promoção")).toBe(false);
  });
  it("sinal pendente: só lembra, sem opções e sem cobrar", () => {
    const t = reminderText({ client: "Bia", service: "Gel", startsAt: start, deposit: { cents: 3000 } }, eve);
    expect(t).toBe("Oi! Passando para lembrar do seu horário de Gel amanhã às 14:30 😊 Te espero com carinho! 💜");
  });
  it("diz hoje quando é no mesmo dia", () => {
    expect(
      reminderText({ client: "Bia", service: "Gel", startsAt: start }, new Date("2026-11-11T12:00:00Z")),
    ).toContain("hoje às 14:30");
  });
  it("usa o texto da dona com as chaves preenchidas, e as opções vêm sempre no fim", () => {
    const t = reminderText({ client: "Bia Souza", service: "Gel", startsAt: start }, eve, {
      template: "{salao}: {nome}, seu {servico} é {dia} às {hora}. {desconhecida}",
      name: "Studio Yumi",
    });
    expect(t.split("\n")[0]).toBe("Studio Yumi: Bia, seu Gel é amanhã às 14:30. {desconhecida} Pode me confirmar?");
    expect(t.endsWith("3 - Cancelar")).toBe(true);
  });
  it("texto em branco volta ao padrão", () => {
    expect(reminderText({ client: "Bia", service: "Gel", startsAt: start }, eve, { template: "   " })).toContain(
      "Passando para lembrar",
    );
  });
});

describe("2º aviso e escolhas da dona", () => {
  it("2º aviso usa o texto padrão com o horário e termina com as opções", async () => {
    const { secondReminderText } = await import("@/features/reminders/text");
    const t = secondReminderText({ client: "Bia Souza", service: "Gel", startsAt: start }, eve);
    expect(t.split("\n")[0]).toBe(
      "Oi! Passando para lembrar do seu horário de Gel amanhã às 14:30 😊 Pode me confirmar?",
    );
    expect(t.endsWith("3 - Cancelar")).toBe(true);
  });
  it("2º aviso para quem já confirmou: só lembra, sem as opções 1/2/3", async () => {
    const { secondReminderText, DEFAULT_SECOND } = await import("@/features/reminders/text");
    const a = { client: "Bia Souza", service: "Gel", startsAt: start };
    const t = secondReminderText(a, eve, {}, true);
    expect(t).toBe("Oi! Passando para lembrar do seu horário de Gel amanhã às 14:30 😊 Te espero com carinho! 💜");
    expect(t).not.toContain("Responda com o número");
    // Texto padrão antigo salvo no banco também vira o lembrete sem pergunta
    expect(secondReminderText(a, eve, { template: `${DEFAULT_SECOND} Pode me confirmar?` }, true)).not.toContain(
      "Pode me confirmar",
    );
    // Texto da dona é respeitado, sem as opções e sem a despedida do app
    expect(secondReminderText(a, eve, { template: "Até {hora}, {nome}!" }, true)).toBe("Até 14:30, Bia!");
  });
  it("2º aviso aceita o texto da dona", async () => {
    const { secondReminderText } = await import("@/features/reminders/text");
    const t = secondReminderText({ client: "Bia", service: "Gel", startsAt: start }, eve, {
      template: "{nome}, confirma {hora}?",
    });
    expect(t.split("\n")[0]).toBe("Bia, confirma 14:30?");
  });
  it("{valor} sai vazio quando não há valor e com R$ quando há", () => {
    const tpl = { template: "Valor: {valor}" };
    expect(reminderText({ client: "Bia", service: "Gel", startsAt: start }, eve, tpl).split("\n")[0]).toBe(
      "Valor: Pode me confirmar?",
    );
    expect(reminderText({ client: "Bia", service: "Gel", startsAt: start, priceCents: 9000 }, eve, tpl)).toMatch(
      /Valor: R\$\s90,00/,
    );
  });
  it("nome do contato inteiro quando a dona escolhe", () => {
    const t = reminderText({ client: "Maria Zona Norte", service: "Gel", startsAt: start }, eve, {
      fullName: true,
      template: "Oi, {nome}!",
    });
    expect(t).toMatch(/^Oi, Maria Zona Norte!/);
  });
});
