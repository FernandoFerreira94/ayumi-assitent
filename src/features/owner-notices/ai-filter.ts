/**
 * Filtro só do que a IA escreve (puro): frases que supõem algo que não vale para todo estabelecimento ou erram a
 * estação. Pedir no prompt não basta. O Admin não passa por aqui: quem edita à mão sabe o que quer dizer.
 */
import type { BankKey, MonthPhrases } from "./phrases";

/** Gênero de quem atende ou das clientes, equipe e quantidade de atendimentos. */
const ASSUMES = [
  /\bjuntas\b|\bvocê mesma\b|\btranquila (para|antes)|clientes (\S+ )?(marcadas|agendadas|queridas|atendidas)/i,
  /\bequipe\b/i,
  /(agenda|dia)( de hoje)?( já)?( está)? (bem )?(chei[ao](?! de (?!client|atend|agend))|movimentad[ao]|lotad[ao]|confirmad[ao])|(horários|agendamentos|atendimentos) confirmados/i,
];
/** Quem recebe a mensagem da data pode não ser mãe nem pai. */
const ASSUMES_RECIPIENT = /você,? (que é )?(mãe|pai)(?![\p{L}])|como (mãe|pai)(?![\p{L}])|seu dia, (mãe|pai)(?![\p{L}])/iu;
/** O fim do expediente sai a qualquer hora, e a abertura já traz a quantidade ao lado. */
const BY_BANK: Partial<Record<BankKey, RegExp>> = {
  dayEnd: /\b(tarde|noite)\b/i,
  opener: /\bum (atendimento|cliente)\b/i,
};

/** Estações que não combinam com o mês (1 a 12) no Brasil. */
function wrongSeason(month: number): RegExp {
  if (month === 12 || month <= 3) return /outono|inverno|primavera/i;
  if (month <= 5) return /ver[ãa]o|inverno|primavera/i;
  if (month <= 8) return /ver[ãa]o|outono|primavera/i;
  return /ver[ãa]o|outono|inverno/i;
}

export function dropAssuming(m: MonthPhrases, month: string): MonthPhrases {
  const season = wrongSeason(Number(month.slice(5)));
  const keep = <K extends string>(lists: Partial<Record<K, string[]>>, bad: (key: K, text: string) => boolean) =>
    Object.fromEntries(
      (Object.entries(lists) as [K, string[]][])
        .map(([key, list]) => [key, list.filter((t) => !season.test(t) && !bad(key, t))] as const)
        .filter(([, list]) => list.length),
    );
  return {
    banks: keep<BankKey>(m.banks, (key, t) => ASSUMES.some((r) => r.test(t)) || !!BY_BANK[key]?.test(t)),
    greetings: keep(m.greetings, (_, t) => ASSUMES_RECIPIENT.test(t)),
  };
}
