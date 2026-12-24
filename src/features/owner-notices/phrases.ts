/**
 * Banco de frases dos avisos (puro): as regras de cada frase, o mês gerado pela IA e a reserva fixa, que vale
 * quando não há mês aprovado ou um grupo dele está incompleto.
 */
export type BankKey =
  | "hello.manha"
  | "hello.noite"
  | "opener"
  | "empty"
  | "dayEnd"
  | "dayEndLate"
  | "weekOpener"
  | "weekTip";

export type MonthPhrases = {
  banks: Partial<Record<BankKey, string[]>>;
  /** Mensagem às clientes por data comemorativa (YYYY-MM-DD) */
  greetings: Record<string, string[]>;
};

/** Quantas frases pedir por grupo e o mínimo para usar o grupo do mês. */
export const BANKS: Record<BankKey, { ask: number; min: number }> = {
  "hello.manha": { ask: 6, min: 3 },
  "hello.noite": { ask: 6, min: 3 },
  opener: { ask: 12, min: 6 },
  empty: { ask: 8, min: 4 },
  dayEnd: { ask: 10, min: 5 },
  dayEndLate: { ask: 6, min: 3 },
  weekOpener: { ask: 5, min: 2 },
  weekTip: { ask: 5, min: 2 },
};
/** Teto de gerações por mês, somando a do job e as do Admin. */
export const MAX_GENERATIONS = 3;
/** O mesmo para a mensagem às clientes, por data. */
export const GREETING_BANK = { ask: 3, min: 1 };

const MAX_CHARS = 110;
const GREETING_MAX_CHARS = 320;

const FIXED: Record<BankKey, readonly string[]> = {
  "hello.manha": ["Bom dia, {nome}!"],
  "hello.noite": ["Boa noite, {nome}!"],
  opener: [
    "Seu dia está organizado.",
    "Vamos com tudo hoje!",
    "Que o dia seja leve.",
    "Olha só o seu dia.",
    "Mais um dia lindo pela frente.",
    "Café na mão e vamos lá.",
  ],
  empty: [
    "Hoje não tem ninguém marcado. Que tal divulgar uma vaga?",
    "Agenda livre hoje! Bom dia para postar seus trabalhos.",
    "Nada marcado por enquanto. Aproveite para respirar.",
    "Dia tranquilo: bom para organizar o espaço e se cuidar.",
    "Agenda livre. Dá tempo de planejar a semana com calma.",
  ],
  dayEnd: [
    "Bom descanso, você fez um ótimo trabalho.",
    "Agora é com você: descanse.",
    "Aproveite a noite e recarregue as energias.",
    "Obrigada por cada detalhe de hoje. Bom descanso!",
    "Missão cumprida. Hora de descansar.",
  ],
  dayEndLate: [
    "Já passou da hora, vai descansar que você merece.",
    "Dia puxado! Descanse bem.",
    "Orgulho de você. Agora é descanso.",
    "Desliga, toma um banho gostoso e cama.",
  ],
  weekOpener: ["Semana nova chegando!"],
  weekTip: ["Boa semana! Conte comigo para lembrar os clientes."],
};

const FIXED_GREETINGS: Record<string, string> = {
  Natal:
    "Oi! 🎄 Passando para te desejar um Natal cheio de amor, paz e momentos lindos com quem você ama. Obrigada por fazer parte do nosso ano! Com carinho, {salao}.",
  "Ano Novo":
    "Oi! ✨ Que o novo ano chegue com saúde, alegria e muitos motivos para sorrir. Obrigada pela confiança de sempre! Com carinho, {salao}.",
  "Dia das Mães":
    "Oi! 💐 Feliz Dia das Mães para você e para todas as mães da sua vida. Que hoje seja de muito carinho e descanso. Com carinho, {salao}.",
  "Dia Internacional da Mulher":
    "Oi! 💜 Feliz Dia da Mulher! Que você siga se sentindo forte, linda e cuidada todos os dias. Com carinho, {salao}.",
  "Dia dos Namorados":
    "Oi! 💕 Feliz Dia dos Namorados! Que hoje tenha muito amor, inclusive o amor-próprio. Com carinho, {salao}.",
  "Dia dos Pais":
    "Oi! 💙 Feliz Dia dos Pais para os pais da sua família. Que seja um dia de abraços e boas memórias. Com carinho, {salao}.",
  Páscoa: "Oi! 🐣 Feliz Páscoa! Que seja um tempo de renovação, doçura e muita paz. Com carinho, {salao}.",
  "Dia do Cliente":
    "Oi! ✨ Hoje é Dia do Cliente e eu não podia deixar de agradecer: muito obrigado por confiar no nosso trabalho. Com carinho, {salao}.",
};

const HELLO_PREFIX: Partial<Record<BankKey, string>> = { "hello.manha": "Bom dia", "hello.noite": "Boa noite" };
/** Cumprimento que não cabe no horário em que o grupo sai. "Boa tarde" não existe em grupo nenhum. */
const WRONG_HELLO: Partial<Record<BankKey, "Bom dia" | "Boa noite">> = {
  "hello.manha": "Boa noite",
  opener: "Boa noite",
  empty: "Boa noite",
  "hello.noite": "Bom dia",
  dayEndLate: "Bom dia",
};
const says = (text: string, hello: string) => text.toLowerCase().includes(hello.toLowerCase());

/** Por que a frase não serve para o grupo (em pt-BR, para quem está editando); null = pode usar. */
export function phraseProblem(group: BankKey | "greeting", text: string): string | null {
  const isGreeting = group === "greeting";
  const max = isGreeting ? GREETING_MAX_CHARS : MAX_CHARS;
  if (!text.trim()) return "A frase está vazia.";
  if (text.length > max) return `Passou de ${max} caracteres.`;
  if (/\d/.test(text)) return "Não pode ter número.";
  if (/R\$|\b(reais|dinheiro|faturamento|faturar|lucros?|preços?|ganhos?|centavos?)\b/i.test(text))
    return "Não pode falar de dinheiro.";
  if (/https?:|www\.|\b[\w-]+\.(com|br|net|org|app|io|me)\b/i.test(text)) return "Não pode ter link.";
  if (/[—–]/.test(text)) return "Não pode ter travessão.";
  if (/\bbolha\b/i.test(text)) return "Não pode citar a Bolha.";
  if (says(text, "Boa tarde")) return 'Não pode dizer "Boa tarde".';
  const allowed = isGreeting ? "{salao}" : group.startsWith("hello.") ? "{nome}" : null;
  const parts = allowed ? text.split(allowed) : [text];
  if (parts.length > 2) return `Use ${allowed} uma vez só.`;
  const rest = parts.join("");
  if (/[{}]/.test(rest)) return "Tem um marcador que este grupo não aceita.";
  if (isGreeting) return text.includes("{salao}") ? null : "Falta o marcador {salao}.";
  const prefix = HELLO_PREFIX[group];
  if (prefix && !text.startsWith(prefix)) return `Precisa começar com "${prefix}".`;
  const wrong = WRONG_HELLO[group];
  if (wrong && says(text, wrong)) return `Este grupo não pode dizer "${wrong}".`;
  return null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null;

function cleanList(group: BankKey | "greeting", raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const texts = raw.filter((t): t is string => typeof t === "string").map((t) => t.trim());
  return [...new Set(texts)].filter((t) => !phraseProblem(group, t));
}

/** Aproveita o que presta de um mês vindo de fora (IA ou banco): descarta inválidas e repetidas, nunca lança. */
export function cleanMonth(raw: unknown, dates: string[]): MonthPhrases {
  const month: MonthPhrases = { banks: {}, greetings: {} };
  if (!isRecord(raw)) return month;
  const banks = isRecord(raw.banks) ? raw.banks : {};
  for (const key of Object.keys(BANKS) as BankKey[]) {
    const list = cleanList(key, banks[key]);
    if (list.length) month.banks[key] = list;
  }
  const greetings = isRecord(raw.greetings) ? raw.greetings : {};
  for (const date of dates) {
    const list = cleanList("greeting", greetings[date]);
    if (list.length) month.greetings[date] = list;
  }
  return month;
}

export type PhraseEdit = { phrases: MonthPhrases } | { problem: string } | { conflict: true };

/**
 * Troca (ou remove, com `text` null) uma frase do mês. `group` é um grupo ou uma data comemorativa; `expected` é o
 * texto que a pessoa estava vendo: se o gravado já é outro, é conflito e nada muda.
 */
export function editPhrase(
  m: MonthPhrases,
  group: string,
  index: number,
  expected: string,
  text: string | null,
): PhraseEdit {
  const bank = Object.hasOwn(BANKS, group) ? (group as BankKey) : null;
  const lists: Record<string, string[] | undefined> = bank ? m.banks : m.greetings;
  const list = Object.hasOwn(lists, group) ? lists[group]! : [];
  if (list[index] !== expected) return { conflict: true };
  const next = text?.trim() ?? null;
  if (next !== null) {
    const problem = phraseProblem(bank ?? "greeting", next);
    if (problem) return { problem };
    if (list.some((t, i) => i !== index && t === next)) return { problem: "Essa frase já está neste grupo." };
  }
  const changed = list.flatMap((t, i) => (i !== index ? [t] : next === null ? [] : [next]));
  return {
    phrases: bank
      ? { ...m, banks: { ...m.banks, [group]: changed } }
      : { ...m, greetings: { ...m.greetings, [group]: changed } },
  };
}

/** As frases do mês se o grupo atingir o mínimo; senão as fixas. */
export function bankOf(key: BankKey, m: MonthPhrases | null): readonly string[] {
  const list = m?.banks[key];
  return list && list.length >= BANKS[key].min ? list : FIXED[key];
}

/** Uma frase qualquer do banco, sem olhar o histórico. */
export const pickAny = (bank: readonly string[], rand: () => number = Math.random): string =>
  bank[Math.floor(rand() * bank.length)]!;

/** Quantos envios recentes evitar num banco deste tamanho. */
export const recentLimit = (size: number): number => Math.max(3, Math.floor(size / 2));

/** Mensagem pronta para as clientes numa data: a do mês, senão a fixa da data comemorativa. */
export function greetingFor(
  date: string,
  holiday: string,
  salon: string,
  m: MonthPhrases | null,
  rand: () => number = Math.random,
): string {
  const list = m?.greetings[date];
  const key = Object.keys(FIXED_GREETINGS).find((k) => holiday.includes(k));
  const fixed = key
    ? FIXED_GREETINGS[key]!
    : `Oi! ✨ Passando para te desejar um feliz ${holiday}, cheio de alegria. Muito obrigado por fazer parte da nossa história! Com carinho, {salao}.`;
  const base = list && list.length >= GREETING_BANK.min ? pickAny(list, rand) : fixed;
  return base.replaceAll("{salao}", () => salon || "sua equipe");
}

/** Põe o nome na saudação; sem nome, leva junto a vírgula que vinha antes dele. */
export function fillHello(text: string, name: string | null): string {
  return name ? text.replaceAll("{nome}", () => name) : text.replace(/,?\s*\{nome\}/g, "");
}
