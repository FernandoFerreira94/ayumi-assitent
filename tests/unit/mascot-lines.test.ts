import { describe, expect, it } from "vitest";
import { speak } from "@/components/brand/voice";
import { agendaLines, HIGHLIGHT, moneyLines, rotation, openingLine, type Say } from "@/features/appointments/mascot-lines";

describe("rotation", () => {
  it("põe o resumo primeiro e alterna um assunto por vez", () => {
    expect(rotation("resumo", [["c1", "c2"], ["m1"], ["a1", "a2", "a3"]])).toEqual([
      "resumo", "c1", "m1", "a1", "c2", "a2", "a3",
    ]);
  });

  it("sem resumo e sem grupos fica vazio", () => {
    expect(rotation(undefined, [[], []])).toEqual([]);
  });
});

describe("moneyLines", () => {
  const today = { isToday: true, receivedCents: 5000, forecastCents: 12000, monthReceivedCents: 80000 };

  it("hoje fala recebido, o que falta e o mês", () => {
    const lines = moneyLines(today, false);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toContain("50,00");
    expect(lines[1]).toContain("70,00");
    expect(lines[2]).toContain("800,00");
  });

  it("com o olhinho fechado não mostra valores", () => {
    const lines = moneyLines(today, true);
    expect(lines.join(" ")).not.toMatch(/\d/);
    expect(lines[0]).toContain("R$ •••••");
  });

  it("sem dinheiro (gerente) não fala de valores; mês null não entra", () => {
    expect(moneyLines({ isToday: true, receivedCents: null, forecastCents: null, monthReceivedCents: null }, false)).toEqual([]);
    expect(moneyLines({ ...today, monthReceivedCents: null }, false)).toHaveLength(2);
  });

  it("outro dia só fala o recebido sobre o previsto", () => {
    expect(moneyLines({ ...today, isToday: false }, false)).toHaveLength(1);
    expect(moneyLines({ isToday: false, receivedCents: 0, forecastCents: 0 }, false)).toEqual([]);
  });
});

describe("agendaLines", () => {
  it("vagas livres e amanhã", () => {
    expect(agendaLines({ monthReceivedCents: 0, freeToday: ["14:00", "15:00"], tomorrowCount: 1 })).toEqual([
      "Ainda tem 2 horários livres hoje. O primeiro é às 14:00.",
      "Amanhã você tem 1 atendimento.",
    ]);
  });

  it("dia fechado não fala de vagas; sem livres comemora", () => {
    expect(agendaLines({ monthReceivedCents: 0, freeToday: null, tomorrowCount: 0 })).toEqual([
      "Amanhã ainda está livre por enquanto.",
    ]);
    expect(agendaLines({ monthReceivedCents: 0, freeToday: [], tomorrowCount: 3 })[0]).toContain("Arrasou");
  });
});

describe("HIGHLIGHT", () => {
  it("separa horas e valores para destaque", () => {
    const parts = "Sobrou 1 horário livre hoje, às 14:30.".split(HIGHLIGHT);
    expect(parts.filter((_, n) => n % 2)).toEqual(["1", "14:30"]);
  });
});

describe("voz do mascote no Painel", () => {
  const say: Say = (moment, vars) => speak("gorila", 2, moment, vars);
  const day = { active: 7, allDone: false, morning: true };
  const facts = { monthReceivedCents: null, freeToday: ["15:00"], tomorrowCount: 1 };

  it("abre com bom dia de manhã e com fim do dia quando tudo foi concluído", () => {
    expect(openingLine(day, true, "Lia", say)).toBe("Acordou, monstro? 7 hoje. A gente amassa.");
    expect(openingLine({ ...day, morning: false }, true, "Lia", say)).toBeNull();
    expect(openingLine({ ...day, active: 1 }, true, "Lia", say)).toBeNull();
    expect(openingLine(day, false, "Lia", say)).toBeNull();
    expect(openingLine({ ...day, active: 0 }, true, "Lia", say)).toBeNull();
    expect(openingLine({ active: 3, allDone: true, morning: false }, true, "Lia", say)).toBe(say("fimDoDia"));
  });

  it("não fala de dinheiro com a voz quando o valor está escondido", () => {
    const input = { isToday: true, receivedCents: 19000, forecastCents: 19000 };
    expect(moneyLines(input, false, say)[0]).toMatch(/Bati no peito/);
    expect(moneyLines(input, true, say)).toEqual(moneyLines(input, true));
  });

  it("vagas: voz com um horário livre e agenda cheia só com atendimento", () => {
    expect(agendaLines(facts, 3, say)[0]).toBe("15:00 tá vazio, hein. Bora, monstro!");
    expect(agendaLines({ ...facts, freeToday: ["15:00", "16:00"] }, 3, say)[0]).toMatch(/2 horários livres/);
    expect(agendaLines({ ...facts, freeToday: [] }, 3, say)[0]).toBe(say("agendaCheia"));
    expect(agendaLines({ ...facts, freeToday: [] }, 0, say)).toEqual(["Amanhã você tem 1 atendimento."]);
  });
});
