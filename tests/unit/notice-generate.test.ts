// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { generateMonth, GenerateError } from "@/features/owner-notices/generate";
import { greetDates, targetMonth } from "@/features/owner-notices/months";
import { BANKS } from "@/features/owner-notices/phrases";

const usage = { input_tokens: 1000, output_tokens: 2000 };
const answer = {
  banks: { opener: ["Que o dia seja leve.", "Ganhe R$ hoje"], "hello.manha": ["Bom dia, {nome}!"] },
  greetings: { "2027-01-01": ["Feliz Ano Novo! Com carinho, {salao}."] },
};

function fake(response: object) {
  const create = vi.fn().mockResolvedValue({ stop_reason: "end_turn", usage, ...response });
  return { client: { messages: { create } } as never, create };
}
const textOf = (value: unknown) => ({ content: [{ type: "text", text: JSON.stringify(value) }] });
const january = { month: "2027-01", dates: [{ date: "2027-01-01", name: "Ano Novo" }] };

describe("qual mês gerar e quais datas", () => {
  it("do dia 20 em diante é o mês seguinte", () => {
    expect(targetMonth("2026-12-24")).toBe("2027-01");
    expect(targetMonth("2027-01-19")).toBe("2027-01");
    expect(targetMonth("2027-01-20")).toBe("2027-02");
  });
  it("só as datas nacionais de mandar carinho", () => {
    expect(greetDates("2027-01")).toEqual([{ date: "2027-01-01", name: "Ano Novo" }]);
    expect(greetDates("2027-07")).toEqual([]);
    // Dia das Mães é "comemorativa", não feriado: também ganha mensagem da IA
    expect(greetDates("2027-05")).toEqual([{ date: "2027-05-09", name: "Dia das Mães" }]);
  });
});

describe("generateMonth", () => {
  it("faz uma chamada só, pedindo JSON com os grupos e as datas do mês", async () => {
    const { client, create } = fake(textOf(answer));
    await generateMonth(january, client);
    expect(create).toHaveBeenCalledTimes(1);
    const req = create.mock.calls[0]![0];
    expect(req).toMatchObject({ model: "claude-haiku-5-5", max_tokens: 6000, thinking: { type: "disabled" } });
    expect(req.output_config.format.type).toBe("json_schema");
    const { banks, greetings } = req.output_config.format.schema.properties;
    expect(Object.keys(banks.properties)).toEqual(Object.keys(BANKS));
    expect(Object.keys(greetings.properties)).toEqual(["2027-01-01"]);
    expect(req.system).toContain("Boa tarde");
  });
  it("o turno da pessoa leva só o mês e as datas", async () => {
    const { client, create } = fake(textOf(answer));
    await generateMonth(january, client);
    expect(create.mock.calls[0]![0].messages).toEqual([
      { role: "user", content: "Mês: janeiro de 2027.\nDatas comemorativas:\n2027-01-01: Ano Novo" },
    ]);
  });
  it("descarta a frase fora das regras e devolve o gasto", async () => {
    const { phrases, usage: spent } = await generateMonth(january, fake(textOf(answer)).client);
    expect(phrases.banks.opener).toEqual(["Que o dia seja leve."]);
    expect(phrases.greetings["2027-01-01"]).toHaveLength(1);
    expect(spent).toEqual({ inputTokens: 1000, outputTokens: 2000, costMicros: 1100 });
  });
  it.each([
    ["resposta cortada", { stop_reason: "max_tokens", ...textOf(answer) }],
    ["texto que não é JSON", { content: [{ type: "text", text: "desculpe" }] }],
    ["nenhuma frase aproveitável", textOf({ banks: {}, greetings: {} })],
  ])("lança com o que já gastou: %s", async (_, response) => {
    const error = await generateMonth(january, fake(response).client).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(GenerateError);
    expect((error as GenerateError).usage.costMicros).toBe(1100);
  });
});
