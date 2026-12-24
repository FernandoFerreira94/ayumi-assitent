import { describe, expect, it } from "vitest";
import { editPhrase, type MonthPhrases } from "@/features/owner-notices/phrases";

const month: MonthPhrases = {
  banks: { opener: ["Que o dia seja leve.", "Vamos com tudo hoje!"] },
  greetings: { "2027-01-01": ["Feliz ano! Com carinho, {salao}."] },
};
const edit = (group: string, index: number, expected: string, text: string | null) =>
  editPhrase(month, group, index, expected, text);

describe("editPhrase", () => {
  it("troca a frase no lugar, sem os espaços das pontas e sem mexer no original", () => {
    expect(edit("opener", 1, "Vamos com tudo hoje!", "  Bom trabalho hoje!  ")).toEqual({
      phrases: { ...month, banks: { opener: ["Que o dia seja leve.", "Bom trabalho hoje!"] } },
    });
    expect(month.banks.opener![1]).toBe("Vamos com tudo hoje!");
  });

  it("remove com null", () => {
    expect(edit("opener", 0, "Que o dia seja leve.", null)).toEqual({
      phrases: { ...month, banks: { opener: ["Vamos com tudo hoje!"] } },
    });
  });

  it("vale para a mensagem de uma data, com as regras dela", () => {
    expect(edit("2027-01-01", 0, "Feliz ano! Com carinho, {salao}.", "Feliz ano!")).toEqual({
      problem: "Falta o marcador {salao}.",
    });
  });

  it("recusa com o motivo", () => {
    expect(edit("opener", 0, "Que o dia seja leve.", "Ganhe R$ hoje")).toEqual({
      problem: "Não pode falar de dinheiro.",
    });
  });

  it("recusa frase repetida no grupo", () => {
    expect(edit("opener", 0, "Que o dia seja leve.", "Vamos com tudo hoje!")).toEqual({
      problem: "Essa frase já está neste grupo.",
    });
  });

  it.each([
    ["opener", 0, "Texto antigo."],
    ["opener", 9, "Que o dia seja leve."],
    ["empty", 0, "Que o dia seja leve."],
    ["constructor", 0, "Que o dia seja leve."],
  ])("conflito quando o gravado não é o esperado (%s, %i)", (group, index, expected) => {
    expect(edit(group, index, expected, "Outra frase.")).toEqual({ conflict: true });
  });
});
