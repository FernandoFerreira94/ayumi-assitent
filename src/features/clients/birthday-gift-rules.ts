// Regras puras do presente de aniversário (sem banco): seguras para o navegador.
import { addDays } from "@/lib/dates";

/** Faixas aceitas na oferta (Ajustes > Mensagens > Aniversário); o banco confere de novo (CHECK da 0111). */
export const OFFER_PCT = { min: 5, max: 50 } as const;
export const OFFER_DAYS = { min: 7, max: 90 } as const;
export const DEFAULT_OFFER_PCT = 15;
export const DEFAULT_OFFER_DAYS = 30;

/** Presente do ano: o % e o último dia em que vale (YYYY-MM-DD). */
export type Gift = { pct: number; validUntil: string };

/** Desconto do presente em centavos: % sobre o total dos serviços, arredondado. */
export const giftOffCents = (totalCents: number, pct: number): number => Math.round((totalCents * pct) / 100);

/** Último dia de validade: o dia do parabéns mais os dias da oferta. */
export const giftValidUntil = (today: string, days: number): string => addDays(today, days);

const inRange = (n: number, r: { min: number; max: number }) => Number.isInteger(n) && n >= r.min && n <= r.max;

/** Campos da oferta (texto da tela) → números válidos, ou null se algum estiver fora da faixa. */
export function parseOffer(pctRaw: string, daysRaw: string): { pct: number; days: number } | null {
  const num = (s: string) => (/^\d{1,3}$/.test(s.trim()) ? Number(s.trim()) : NaN);
  const pct = num(pctRaw);
  const days = num(daysRaw);
  return inRange(pct, OFFER_PCT) && inRange(days, OFFER_DAYS) ? { pct, days } : null;
}
