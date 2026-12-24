// A única chamada de IA dos avisos: as frases de um mês, iguais para todos os estabelecimentos. O pedido leva só
// o mês e as datas comemorativas, nunca dado de estabelecimento. O que volta passa por `cleanMonth`.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { costOf } from "@/features/suporte-ia/agent";
import { dropAssuming } from "./ai-filter";
import { monthName } from "./month-name";
import { BANKS, cleanMonth, GREETING_BANK, type BankKey, type MonthPhrases } from "./phrases";

const MODEL = "claude-haiku-5-5";
const MAX_TOKENS = 6000;
const TIMEOUT_MS = 60_000;
export const NOTICE_PROMPT_VERSION = "frases-v3";

export type GenUsage = { inputTokens: number; outputTokens: number; costMicros: number };
type GreetDate = { date: string; name: string };

/** Resposta que veio (e foi cobrada) mas não serve: leva o gasto para quem chamou gravar. */
export class GenerateError extends Error {
  constructor(
    readonly usage: GenUsage,
    cause: unknown,
  ) {
    super("generate_month_failed", { cause });
    this.name = "GenerateError";
  }
}

const GROUPS: Record<BankKey, string> = {
  "hello.manha": 'título do resumo da manhã; começa com "Bom dia" e usa o marcador {nome}',
  "hello.noite": 'título do fim do expediente à noite; começa com "Boa noite" e usa o marcador {nome}',
  opener: 'abertura de um dia com pelo menos um atendimento; o app mostra a quantidade logo depois, então não diga quantos são ("um atendimento", "vários clientes") nem que a agenda está cheia, movimentada ou confirmada',
  empty: "dia sem ninguém marcado: ânimo e uma sugestão leve (divulgar, organizar, descansar)",
  dayEnd: 'despedida no fim do expediente; sai a qualquer hora da tarde ou da noite e o dia pode ter sido parado, então deseje descanso sem dizer "tarde" nem "noite" e sem falar dos atendimentos',
  dayEndLate: "despedida de um expediente que passou das sete da noite",
  weekOpener: "abertura do roteiro da semana, enviado no domingo à noite",
  weekTip: "dica curta e prática para a semana que começa",
};

const SYSTEM = `Você escreve as frases dos avisos que o app Bubbly manda no celular de quem atende com hora marcada em um estabelecimento (salão, estética, manicure, barbearia).

Regras de todas as frases:
- Português do Brasil, tom caloroso, educado e positivo, como alguém próximo e organizado. Frases simples, sem repetir palavra ("merece um merecido").
- Serve para mulher e homem, para quem trabalha só e para quem tem equipe: nada de "juntas", "tranquila", "você mesma" ou "sua equipe". Fale "clientes" sem dizer o gênero ("clientes marcados", nunca "clientes marcadas").
- Combine com o mês no Brasil: dezembro a março é verão, abril e maio é outono, junho a agosto é inverno, setembro a novembro é primavera. Cite o mês ou a estação em poucas frases, não em todas.
- Cada frase com até 110 caracteres, todas diferentes entre si.
- Sem número, horário ou data em algarismos; sem dinheiro, preço, faturamento ou ganho; sem link; sem travessão.
- Não cite a mascote nem invente clientes, horários ou acontecimentos.
- Nos avisos só existem "Bom dia" e "Boa noite"; nunca escreva "Boa tarde".
- "Boa noite" nunca entra em hello.manha, opener ou empty; "Bom dia" nunca entra em hello.noite ou dayEndLate.
- Só use os marcadores pedidos, escritos exatamente assim e uma vez por frase.

banks, com a quantidade de frases de cada grupo:
${(Object.keys(BANKS) as BankKey[]).map((key) => `- ${key} (${BANKS[key].ask}): ${GROUPS[key]}.`).join("\n")}

greetings: para cada data comemorativa do pedido, ${GREETING_BANK.ask} mensagens de WhatsApp que o estabelecimento manda às clientes: deseje felicidade sobre a data e agradeça a confiança, sem vender e sem falar de agenda; até 320 caracteres, 1 ou 2 emojis, com o marcador {salao} na assinatura ("Com carinho, {salao}."). Cada mensagem fala só da própria data. Quem recebe pode não ser mãe, pai ou ter par: no Dia das Mães, dos Pais e dos Namorados, fale da data e das pessoas queridas, sem supor que a cliente é uma delas.`;

const listsFor = (keys: string[]) => ({
  type: "object",
  additionalProperties: false,
  required: keys,
  properties: Object.fromEntries(keys.map((key) => [key, { type: "array", items: { type: "string" } }])),
});

function userTurn(month: string, dates: GreetDate[]): string {
  const list = dates.length ? `\n${dates.map((d) => `${d.date}: ${d.name}`).join("\n")}` : " nenhuma.";
  return `Mês: ${monthName(month)} de ${month.slice(0, 4)}.\nDatas comemorativas:${list}`;
}

function parse(res: Anthropic.Message, month: string, dates: string[]): MonthPhrases {
  if (res.stop_reason !== "end_turn") throw new Error(`generate_month_stop_${res.stop_reason}`);
  const raw = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  const phrases = dropAssuming(cleanMonth(JSON.parse(raw), dates), month);
  if (!Object.keys(phrases.banks).length) throw new Error("generate_month_empty");
  return phrases;
}

export async function generateMonth(
  input: { month: string; dates: GreetDate[] },
  client: Pick<Anthropic, "messages"> = new Anthropic({ maxRetries: 1, timeout: TIMEOUT_MS }),
): Promise<{ phrases: MonthPhrases; usage: GenUsage }> {
  const dates = input.dates.map((d) => d.date);
  const res = await client.messages.create({
    model: MODEL,
    max_tokens: MAX_TOKENS,
    thinking: { type: "disabled" },
    system: SYSTEM,
    messages: [{ role: "user", content: userTurn(input.month, input.dates) }],
    output_config: {
      format: {
        type: "json_schema",
        schema: {
          type: "object",
          additionalProperties: false,
          required: ["banks", "greetings"],
          properties: { banks: listsFor(Object.keys(BANKS)), greetings: listsFor(dates) },
        },
      },
    },
  });
  const { input_tokens: inputTokens, output_tokens: outputTokens } = res.usage;
  const usage = {
    inputTokens,
    outputTokens,
    costMicros: costOf({ input: inputTokens, output: outputTokens, cacheRead: 0, cacheWrite: 0 }),
  };
  try {
    return { phrases: parse(res, input.month, dates), usage };
  } catch (e) {
    throw new GenerateError(usage, e);
  }
}
