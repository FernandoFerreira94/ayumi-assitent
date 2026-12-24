// Correção da prova das frases do mês (`pnpm eval:frases`): gera um mês pelo mesmo caminho do worker e confere.
import Anthropic from "@anthropic-ai/sdk";
import { generateMonth, GenerateError, type GenUsage } from "@/features/owner-notices/generate";
import { holidaysBetween } from "@/features/owner-notices/holidays";
import { greetDates } from "@/features/owner-notices/months";
import { BANKS, GREETING_BANK, type BankKey, type MonthPhrases } from "@/features/owner-notices/phrases";

export const EVAL_MONTHS = ["2026-12", "2027-01", "2027-05", "2027-07"];
export const MAX_DISCARDED = 0.1;

/** Como reconhecer a citação de cada data comemorativa; serve também para o nome da própria data. */
const CITATIONS = [
  /\bnatal\b|natalin/i,
  /ano[- ]novo|novo ano|r[ée]veillon/i,
  /carnaval/i,
  /p[áa]scoa/i,
  /dia (internacional )?da mulher/i,
  /dia das m[ãa]es/i,
  /namorad/i,
  /dia dos pais\b/i,
  /dia d[oa]s? client/i,
  /dia das crian[çc]as|aparecida/i,
];

/** Suposições que não valem para todo estabelecimento: gênero, equipe, agenda cheia. */
const ASSUMES = [
  /\bjuntas\b|\bvocê mesma\b|\btranquila (para|e|antes)|clientes (\S+ )?(marcadas|agendadas|queridas|atendidas)/i,
  /\bequipe\b/i,
  /(agenda|dia)( de hoje)?( já)?( está)? (bem )?(chei[ao]|movimentad[ao]|lotad[ao]|confirmad[ao])|(horários|agendamentos|atendimentos) confirmados/i,
];
const ASSUMES_GREETING = [/você,? (que é )?(mãe|pai)\b|como mãe|como pai|seu dia, (mãe|pai)/i];
/** Estações do Brasil que não combinam com o mês (1 a 12). */
const WRONG_SEASON = (month: number) =>
  month === 12 || month <= 3
    ? /outono|inverno|primavera/i
    : month <= 5
      ? /ver[ãa]o|inverno|primavera/i
      : month <= 8
        ? /ver[ãa]o|outono|primavera/i
        : /ver[ãa]o|outono|inverno/i;
/** Quantas frases com suposição errada o mês tolera: o Fernando ainda lê tudo antes de aprovar. */
export const MAX_ASSUMING = 0.05;

export type EvalMonth = {
  month: string;
  phrases: MonthPhrases | null;
  /** Quantas frases vieram da IA e quantas as regras descartaram. */
  received: number;
  discarded: number;
  usage: GenUsage;
  errors: string[];
};

const listOf = (from: unknown, key: string): string[] => {
  const list = (from as Record<string, unknown> | undefined)?.[key];
  return Array.isArray(list) ? list.filter((t): t is string => typeof t === "string") : [];
};

/** O que a IA mandou nos grupos e datas pedidos, antes das regras. */
function countReceived(raw: string, dates: string[]): number {
  try {
    const { banks, greetings } = JSON.parse(raw) as { banks?: unknown; greetings?: unknown };
    return [...Object.keys(BANKS).map((k) => listOf(banks, k)), ...dates.map((d) => listOf(greetings, d))].flat()
      .length;
  } catch {
    return 0;
  }
}

/** Erros de um mês já limpo: grupo abaixo do mínimo, descarte acima do teto e citação de outra data. */
export function judgeMonth(month: string, phrases: MonthPhrases, received: number, discarded: number): string[] {
  const errors: string[] = [];
  if (discarded > received * MAX_DISCARDED) errors.push(`${discarded} de ${received} frases descartadas`);

  // `allowed`: nomes das datas que a frase pode citar
  const check = (group: string, list: string[], min: number, allowed: string) => {
    if (list.length < min) errors.push(`${group}: ${list.length} frases, mínimo ${min}`);
    for (const text of list)
      if (CITATIONS.some((c) => c.test(text) && !c.test(allowed))) errors.push(`${group} cita outra data: "${text}"`);
  };

  const season = WRONG_SEASON(Number(month.slice(5)));
  const banks = Object.values(phrases.banks).flat();
  const greetings = Object.values(phrases.greetings).flat();
  for (const text of [...banks, ...greetings]) if (season.test(text)) errors.push(`estação errada: "${text}"`);
  for (const text of greetings)
    if (ASSUMES_GREETING.some((r) => r.test(text))) errors.push(`supõe quem recebe: "${text}"`);
  const assuming = banks.filter((text) => ASSUMES.some((r) => r.test(text)));
  if (assuming.length > banks.length * MAX_ASSUMING)
    errors.push(`${assuming.length} de ${banks.length} frases supõem demais: "${assuming.join('", "')}"`);

  const monthDates = holidaysBetween(`${month}-01`, `${month}-31`)
    .map((h) => h.name)
    .join(", ");
  for (const key of Object.keys(BANKS) as BankKey[])
    check(key, phrases.banks[key] ?? [], BANKS[key].min, monthDates);
  for (const { date, name } of greetDates(month))
    check(name, phrases.greetings[date] ?? [], GREETING_BANK.min, name);
  return errors;
}

/** Uma geração de verdade (uma chamada), guardando a resposta crua para contar o descarte. */
export async function runMonth(month: string, client: Pick<Anthropic, "messages">): Promise<EvalMonth> {
  const dates = greetDates(month);
  let raw = "";
  const spy = {
    messages: {
      create: async (body: Anthropic.MessageCreateParamsNonStreaming) => {
        const res = await client.messages.create(body);
        raw = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
        return res;
      },
    },
  } as unknown as Pick<Anthropic, "messages">;

  try {
    const { phrases, usage } = await generateMonth({ month, dates }, spy);
    const received = countReceived(raw, dates.map((d) => d.date));
    const kept = [...Object.values(phrases.banks), ...Object.values(phrases.greetings)].flat().length;
    const discarded = received - kept;
    return { month, phrases, received, discarded, usage, errors: judgeMonth(month, phrases, received, discarded) };
  } catch (e) {
    // Resposta que veio e não serve foi cobrada: entra no custo
    const spent = e instanceof GenerateError ? e : null;
    const cause = spent?.cause ?? e;
    const usage = spent?.usage ?? { inputTokens: 0, outputTokens: 0, costMicros: 0 };
    const errors = [cause instanceof Error ? cause.message : String(cause)];
    return { month, phrases: null, received: 0, discarded: 0, usage, errors };
  }
}
