import { weekdayOf } from "@/features/hours/slots";
import type { DatePref } from "@/features/messaging/date-pref";
import { isOptionReply } from "@/features/messaging/replies";
import { formatBRL } from "@/lib/dates";
import { openingPhrase, preferenceText, type Shift } from "./rules";

/**
 * Etapa da oferta pelo WhatsApp. `notified` = só o aviso antigo (push para a dona);
 * `offered`/`declined`/`ask_day` = esperando resposta da cliente (ofertas abertas); o resto é final.
 */
export type OfferStage =
  | "notified"
  | "offered"
  | "declined"
  | "ask_day"
  | "accepted"
  | "taken"
  | "kept"
  | "changed"
  | "removed"
  | "handoff";

/** Etapas em que a oferta ainda espera resposta da cliente. */
export const OPEN_STAGES: OfferStage[] = ["offered", "declined", "ask_day"];

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

// O Intl usa espaço sem quebra entre "R$" e o valor; na mensagem vai espaço comum.
const brl = (cents: number) => formatBRL(cents).replace(/ /g, " ");

export function offerText(a: {
  clientName: string;
  date: string;
  time: string;
  service: string;
  depositCents: number | null;
}): string {
  const first = a.clientName.trim().split(/\s+/)[0] ?? "";
  const deposit = a.depositCents ? ` Para garantir, peço um sinal de ${brl(a.depositCents)}.` : "";
  return (
    `Oi, ${first}! Abriu um horário ${openingPhrase(a.date, a.time)} para ${a.service}. Quer esse horário?${deposit}` +
    `\n\n1 · Quero\n2 · Não posso`
  );
}

export const TAKEN_TEXT = "Poxa, esse horário acabou de ser preenchido. Você continua na lista e aviso no próximo.";
export const KEEP_OR_CHANGE_TEXT = "Tudo bem! Quer continuar na lista?\n\n1 · Continuar na lista\n2 · Mudar o dia";
export const KEPT_TEXT = "Combinado, continuo te avisando.";
export const ASK_DAY_TEXT = "Qual dia e turno ficam melhores para você?";
export const REMOVED_TEXT = "Tudo bem, tirei você da lista.";

export const changedText = (weekdays: number[], shifts: string[]): string =>
  `Anotado: ${preferenceText(weekdays, shifts)}. Aviso quando abrir.`;

/** Só o número sozinho ("1", "opção 1", "1."); qualquer texto junto vai para a dona ler. */
export function parseOfferNumber(raw: string): 1 | 2 | null {
  if (!isOptionReply(raw)) return null;
  const t = plain(raw).replace(/^(opcao|numero) /, "");
  if (t === "1" || t === "um") return 1;
  if (t === "2" || t === "dois") return 2;
  return null;
}

const DAYS: [RegExp, number[]][] = [
  [/\bdom(ingo)?s?\b/, [0]],
  [/\bseg(unda)?s?(-feiras?| feiras?)?\b/, [1]],
  [/\bterca?s?(-feiras?| feiras?)?\b/, [2]],
  [/\bqua(rta)?s?(-feiras?| feiras?)?\b/, [3]],
  [/\bqui(nta)?s?(-feiras?| feiras?)?\b/, [4]],
  [/\bsex(ta)?s?(-feiras?| feiras?)?\b/, [5]],
  [/\bsab(ado)?s?\b/, [6]],
  [/\bfim de semana\b|\bfds\b/, [0, 6]],
];
const SHIFTS: [RegExp, Shift][] = [
  [/\bmanha\b/, "manha"],
  [/\btarde\b/, "tarde"],
  [/\bnoite\b/, "noite"],
];

/** Dias e turnos que a cliente citou ("terça ou quinta de manhã"). null = não achou nada. */
export function parseWaitPref(raw: string): { weekdays: number[]; shifts: Shift[] } | null {
  const t = plain(raw);
  const days = new Set<number>();
  for (const [re, wds] of DAYS) if (re.test(t)) wds.forEach((d) => days.add(d));
  const shifts = SHIFTS.filter(([re]) => re.test(t)).map(([, s]) => s);
  if (days.size === 0 && shifts.length === 0) {
    return /\bqualquer (dia|horario|hora|turno)\b|\btanto faz\b/.test(t) ? { weekdays: [], shifts: [] } : null;
  }
  return { weekdays: [...days].sort((a, b) => a - b), shifts };
}

/** Só a saudação do começo ("boa tarde!", "bom dia, tudo bem?"): sobra o que a cliente de fato pediu ("" = só cumprimentou). */
export function stripGreeting(raw: string): string {
  const t = plain(raw).replace(/^(bom dia|boa tarde|boa noite)\b( (tudo bem|td bem|tudo bom|como vai))?/, "").trim();
  return t === plain(raw) ? raw : t;
}

/** Pedido para sair da lista ("pode tirar", "não quero mais", "me tira da lista"). */
export function wantsOut(raw: string): boolean {
  const t = plain(raw);
  return (
    // "tirar" solto é outro assunto ("tira uma dúvida", "tirar o sinal"): só vale no fim da frase ou com "da lista"
    /\b(pode (me )?tira(r)?|me tira(r)?)( da lista)?$/.test(t) ||
    /\btira(r)? (me )?da lista\b/.test(t) ||
    /\b(nao quero mais|nao quero ficar|nao tenho mais interesse|cancela(r)? (a |minha )?(lista|espera))\b/.test(t) ||
    /\bsai(r)? da lista\b/.test(t)
  );
}

/** Preferência que sai do pedido de novo horário (DatePref): a data vira dia da semana, o período vira turno. */
export function prefFromDatePref(p: DatePref): { weekdays: number[]; shifts: Shift[] } | null {
  const weekdays = p.date ? [weekdayOf(p.date)] : [];
  const shifts: Shift[] = p.period ? [p.period] : [];
  return weekdays.length || shifts.length ? { weekdays, shifts } : null;
}
