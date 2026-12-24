// @vitest-environment node
// Parte pura da prova das frases do mês (cliente falso: nenhuma chamada à IA).
import { describe, expect, it, vi } from "vitest";
import { BANKS, type BankKey } from "@/features/owner-notices/phrases";
import { runMonth } from "../../scripts/lib/eval-frases";

const WORDS = ["um", "dois", "três", "quatro", "cinco", "seis", "sete", "oito", "nove", "dez", "onze", "doze"];
const HELLO: Partial<Record<BankKey, string>> = { "hello.manha": "Bom dia, {nome}! ", "hello.noite": "Boa noite, {nome}! " };

/** Um mês completo e válido, com a quantidade pedida em cada grupo. */
function answer(greetings: Record<string, string[]> = {}) {
  const banks = Object.fromEntries(
    (Object.keys(BANKS) as BankKey[]).map((key) => [
      key,
      WORDS.slice(0, BANKS[key].ask).map((w) => `${HELLO[key] ?? ""}Frase ${w}.`),
    ]),
  );
  return { banks, greetings };
}

const usage = { input_tokens: 1000, output_tokens: 2000 };
const clientFor = (value: unknown) =>
  ({
    messages: {
      create: vi
        .fn()
        .mockResolvedValue({ stop_reason: "end_turn", usage, content: [{ type: "text", text: JSON.stringify(value) }] }),
    },
  }) as never;
const natal = (text: string) => ({ "2026-12-25": [text] });

describe("prova das frases do mês", () => {
  it("aprova um mês completo, com a mensagem falando da própria data", async () => {
    const r = await runMonth("2026-12", clientFor(answer(natal("Feliz Natal! Com carinho, {salao}."))));
    expect(r.errors).toEqual([]);
    expect(r).toMatchObject({ discarded: 0, usage: { costMicros: 1100 } });
  });
  it("reprova grupo abaixo do mínimo", async () => {
    const value = answer();
    value.banks.opener = value.banks.opener!.slice(0, 5);
    expect((await runMonth("2027-07", clientFor(value))).errors).toEqual(["opener: 5 frases, mínimo 6"]);
  });
  it("reprova data sem mensagem", async () => {
    expect((await runMonth("2026-12", clientFor(answer()))).errors).toEqual(["Natal: 0 frases, mínimo 1"]);
  });
  it("reprova mais de 10% descartadas", async () => {
    const value = answer();
    value.banks.opener = [...value.banks.opener!.slice(0, 6), ...Array(6).fill("Vaga 1.")];
    const r = await runMonth("2027-07", clientFor(value));
    expect(r.discarded).toBe(6);
    expect(r.errors).toEqual(["6 de 58 frases descartadas"]);
  });
  it("reprova mensagem que cita outra data", async () => {
    const text = "Feliz Natal e um ótimo Ano Novo! Com carinho, {salao}.";
    expect((await runMonth("2026-12", clientFor(answer(natal(text))))).errors).toEqual([`Natal cita outra data: "${text}"`]);
  });
  it("frase de grupo pode citar data do próprio mês, não a de outro", async () => {
    const value = answer({ "2027-05-09": ["Feliz Dia das Mães! Com carinho, {salao}."] });
    value.banks.weekOpener = ["Semana de Dia das Mães!", "Já pensou no Natal?"];
    expect((await runMonth("2027-05", clientFor(value))).errors).toEqual(['weekOpener cita outra data: "Já pensou no Natal?"']);
  });
  it("reprova estação errada, mensagem que chama a cliente de mãe e muitas suposições", async () => {
    const value = answer({ "2027-05-09": ["Um dia lindo para celebrar você, mãe! Com carinho, {salao}."] });
    value.banks.weekTip = ["Que a primavera traga leveza.", "Respire."];
    value.banks.opener = ["Vamos juntas!", "Sua agenda está cheia.", "Horários confirmados.", "A.", "B.", "C."];
    const { errors } = await runMonth("2027-05", clientFor(value));
    expect(errors).toHaveLength(3);
    expect(errors[0]).toMatch(/estação errada: "Que a primavera/);
    expect(errors[1]).toMatch(/supõe quem recebe/);
    expect(errors[2]).toMatch(/^3 de \d+ frases supõem demais/);
  });
  it("resposta que não serve vira erro, com o gasto", async () => {
    const r = await runMonth("2027-07", clientFor({ banks: {}, greetings: {} }));
    expect(r.errors).toEqual(["generate_month_empty"]);
    expect(r.usage.costMicros).toBe(1100);
  });
});
