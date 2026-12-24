import { describe, expect, it } from "vitest";
import { dropAssuming } from "@/features/owner-notices/ai-filter";

const opener = (texts: string[], month: string) =>
  dropAssuming({ banks: { opener: texts }, greetings: {} }, month).banks.opener ?? [];

describe("filtro do que a IA escreve", () => {
  it("descarta a estação que não é a do mês no Brasil", () => {
    const texts = ["A primavera chega com novidades.", "O outono pede calma."];
    expect(opener(texts, "2027-05")).toEqual(["O outono pede calma."]);
    expect(opener(texts, "2027-10")).toEqual(["A primavera chega com novidades."]);
    expect(opener(["Que verão bonito!"], "2026-12")).toHaveLength(1);
  });
  it("descarta gênero, equipe e quantidade que o app não sabe", () => {
    const bad = [
      "Vamos juntas!",
      "Hoje tem clientes marcadas para você.",
      "Capriche com toda a equipe.",
      "Sua agenda de hoje está cheia.",
      "Seus agendamentos confirmados esperam.",
      "Um atendimento marcado já é um ótimo começo.",
    ];
    expect(opener([...bad, "Hoje tem clientes marcados."], "2027-07")).toEqual(["Hoje tem clientes marcados."]);
  });
  it("fim do expediente não fala da hora; depois das 19h pode", () => {
    const m = { banks: { dayEnd: ["Aproveite a noite.", "Descanse bem."], dayEndLate: ["Boa noite de sono."] }, greetings: {} };
    expect(dropAssuming(m, "2027-07").banks).toEqual({ dayEnd: ["Descanse bem."], dayEndLate: ["Boa noite de sono."] });
  });
  it("mensagem da data não chama a cliente de mãe, e a data sem frase some (vale a fixa)", () => {
    const bad = "Um dia lindo para celebrar você, mãe! Com carinho, {salao}.";
    const good = "Feliz Dia das Mães para você e para as mães da sua vida! Com carinho, {salao}.";
    const run = (list: string[]) => dropAssuming({ banks: {}, greetings: { "2027-05-09": list } }, "2027-05").greetings;
    expect(run([bad, good])).toEqual({ "2027-05-09": [good] });
    expect(run([bad])).toEqual({});
  });
});
