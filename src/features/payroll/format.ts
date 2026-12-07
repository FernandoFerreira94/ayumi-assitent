// Textos de dinheiro e datas do fechamento (puro: serve às telas e aos avisos).
import { formatBRL } from "@/lib/dates";

/** "R$ 1.424" em reais cheios, "R$ 1.424,50" com centavos (espaço comum, não o inseparável do Intl). */
export const money = (cents: number): string =>
  cents % 100 === 0 ? `R$ ${(cents / 100).toLocaleString("pt-BR")}` : formatBRL(cents).replace(/ /g, " ");

/** "+ R$ 40" / "− R$ 100": ajustes com o sinal à vista. */
export const signedMoney = (cents: number): string => `${cents < 0 ? "−" : "+"} ${money(Math.abs(cents))}`;

export const METHOD_LABEL = { pix: "Pix", cash: "Dinheiro", transfer: "Transferência", other: "Outro" } as const;
export type PayMethod = keyof typeof METHOD_LABEL;

/** "16/12" de "2026-12-16". */
export const dm = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Dias inteiros desde `date` até `today` (YYYY-MM-DD). */
export const daysSince = (date: string, today: string): number =>
  Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${date}T12:00:00Z`)) / 86_400_000);

/** "O período terminou ontem" / "terminou há 3 dias". */
export const endedText = (endedDaysAgo: number): string =>
  endedDaysAgo <= 1 ? "O período terminou ontem" : `O período terminou há ${endedDaysAgo} dias`;

/** Valor digitado ("100", "100,50", "R$ 1.250,5") em centavos; null se não for um valor. */
export function parseMoneyInput(raw: string): number | null {
  const s = raw.replace(/R\$|\s/g, "").replace(/\.(?=\d{3}(\D|$))/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const cents = Math.round(Number(s) * 100);
  return cents > 0 ? cents : null;
}
