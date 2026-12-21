import { formatTime, todayStr } from "@/lib/dates";

/** No máximo 4 horários por oferta (mais que isso vira lista, e a cliente se perde). */
export const MAX_OFFER_SLOTS = 4;

const WEEKDAY = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

/** "Qui 24/12": dia da semana abreviado e data, no fuso do estabelecimento. */
export function offerDay(d: Date): string {
  const date = todayStr(d);
  const wd = new Date(`${date}T12:00:00-03:00`).getUTCDay();
  return `${WEEKDAY[wd]} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
}

/** Última opção da oferta: a cliente diz que nenhum horário serve (número = quantidade de horários + 1). */
export const NONE_OPTION_TEXT = "Nenhum desses dá para mim";

/** Resposta automática quando a cliente diz que nenhum horário serve. */
export const DECLINED_REPLY = "Sem problema! Me conta qual dia e horário ficam melhores para você que eu vejo aqui 😊";

/** Mensagem da oferta: os horários numerados, a opção "nenhum" no fim e o pedido para responder com o número. */
export function offerText(service: string, slots: Date[]): string {
  const lines = slots.map((s, i) => `${i + 1} - ${offerDay(s)} às ${formatTime(s)}`);
  lines.push(`${slots.length + 1} - ${NONE_OPTION_TEXT}`);
  return `Oi! Tenho estes horários para o seu ${service}:\n${lines.join("\n")}\n\nResponda com o número do que fica melhor 😊`;
}

// "nenhum", "nenhum desses", "nenhum dá", o texto da própria opção... Frase com mais coisa (um dia pedido) fica de
// fora: é conversa com a profissional, que lê o dia
const NONE_RE = /^\s*nenhum(a)?(\s+(desses|destes|deles))?(\s+(hor[aá]rios?))?(\s+(d[aá]|serve|funciona))?(\s+para\s+mim|\s+pra\s+mim)?\s*[.!]?\s*$/i;

/**
 * Só o número sozinho vale: 1..count escolhe o horário; count+1 (ou "nenhum") = nenhum serve.
 * "2 ou 3", número fora da lista e "dois" não escolhem nada.
 */
export function pickOption(text: string, count: number): number | "none" | null {
  if (NONE_RE.test(text)) return "none";
  const m = /^\s*(\d)\s*[.!]?\s*$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
  if (n === count + 1) return "none";
  return n >= 1 && n <= count ? n : null;
}

/** Horários da oferta: sem repetidos, em ordem, de 1 a 4, todos no futuro. */
export function validateSlots(slots: Date[], now: Date): Date[] | "EMPTY" | "TOO_MANY" | "PAST" {
  const unique = [...new Map(slots.map((s) => [s.getTime(), s])).values()].sort((a, b) => a.getTime() - b.getTime());
  if (unique.length === 0) return "EMPTY";
  if (unique.length > MAX_OFFER_SLOTS) return "TOO_MANY";
  if (unique.some((s) => s.getTime() <= now.getTime())) return "PAST";
  return unique;
}
