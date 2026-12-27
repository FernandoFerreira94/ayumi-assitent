import { describe, expect, it } from "vitest";
import { bondLevel, speak, type BondLevel, type Moment } from "@/components/brand/voice";

const KINDS = ["bolha", "gorila", "mia", "topete", "capivara", "papagaio"] as const;
const MOMENTS: Moment[] = ["bomDia", "horarioLivre", "dinheiro", "agendaCheia", "fimDoDia", "agendou"];
const LEVELS: BondLevel[] = [0, 1, 2];

describe("bondLevel", () => {
  it("sobe aos 10 e aos 40 dias", () => {
    expect([0, 9, 10, 39, 40].map((d) => bondLevel(d, false))).toEqual([0, 0, 1, 1, 2]);
  });

  it("no modo mais formal fica em recém-chegado", () => {
    expect(bondLevel(99, true)).toBe(0);
  });
});

describe("speak", () => {
  it("quem não tem voz própria devolve null", () => {
    expect(speak("caramelo", 2, "agendou")).toBeNull();
  });

  it("preenche os valores", () => {
    expect(speak("gorila", 2, "horarioLivre", { hora: "15:00" })).toBe("15:00 tá vazio, hein. Bora, monstro!");
    expect(speak("bolha", 0, "dinheiro", { valor: "R$ 190,00" })).toBe("Já entrou R$ 190,00 hoje. Parabéns!");
  });

  it("alonga o nome que termina em vogal", () => {
    expect(speak("bolha", 2, "bomDia", { nome: "Lia", n: 7 })).toBe("Liaaa, bom dia! 7 hoje e eu do seu lado o dia todo.");
    expect(speak("bolha", 2, "bomDia", { nome: "Miriam", n: 7 })).toBe("Miriam, bom dia! 7 hoje e eu do seu lado o dia todo.");
  });

  it("sem nome não sobra vírgula", () => {
    expect(speak("bolha", 0, "bomDia", { nome: null, n: 7 })).toBe("Bom dia! Hoje tem 7 pessoas na agenda.");
    expect(speak("bolha", 2, "bomDia", { nome: null, n: 7 })).toBe("Bom dia! 7 hoje e eu do seu lado o dia todo.");
    expect(speak("papagaio", 1, "bomDia", { nome: null, n: 7 })).toBe("Já soube? 7 na agenda hoje!");
  });

  it("toda fala sai inteira, com e sem nome", () => {
    for (const kind of KINDS)
      for (const level of LEVELS)
        for (const moment of MOMENTS)
          for (const nome of ["Lia", null]) {
            const text = speak(kind, level, moment, { nome, n: 7, hora: "15:00", valor: "R$ 190,00" })!;
            expect(text, `${kind} ${level} ${moment}`).toBeTruthy();
            expect(text).not.toMatch(/\{|undefined|null|—|^[\s,]/);
            expect(text[0]).toBe(text[0].toUpperCase());
          }
  });
});
