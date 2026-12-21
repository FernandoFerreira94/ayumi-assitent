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

/** Mensagem da oferta: os horários numerados e o pedido para responder com o número. */
export function offerText(service: string, slots: Date[]): string {
  const lines = slots.map((s, i) => `${i + 1} - ${offerDay(s)} às ${formatTime(s)}`);
  return `Oi! Tenho estes horários para o seu ${service}:\n${lines.join("\n")}\n\nResponda com o número do que fica melhor 😊`;
}

/** Só o número sozinho (1..count) vale; "2 ou 3", "5" e "dois" não escolhem nada. */
export function pickOption(text: string, count: number): number | null {
  const m = /^\s*(\d)\s*[.!]?\s*$/.exec(text);
  if (!m) return null;
  const n = Number(m[1]);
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
