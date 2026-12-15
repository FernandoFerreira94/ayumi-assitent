// Totais do fechamento da equipe. Funções puras: o banco só entrega os números.
import type { Bond } from "@/features/team/terms";

export type Direction = "pay" | "receive";

export type DraftAdjustment = {
  /** null = ainda não gravado (correção calculada na prévia) */
  id: string | null;
  amountCents: number;
  reason: string;
  source: "manual" | "correction";
  /** Fechamento de onde a correção veio (só `correction`) */
  originClosingId?: string;
};

export type DraftLine = {
  professionalId: string;
  name: string;
  bond: Bond;
  appointments: number;
  receivedCents: number;
  shareCents: number;
  rentCents: number;
  salaryCents: number | null;
  adjustments: DraftAdjustment[];
  adjustCents: number;
  totalCents: number;
  direction: Direction;
  detail: {
    services: { name: string; count: number }[];
    days: { date: string; count: number }[];
  };
};

/**
 * Quanto o salão deve à profissional, com sinal: funcionária e parceira = parte + ajuste; aluguel = ajuste − aluguel
 * (ela deve o aluguel; ajuste positivo abate). Base comum do total e das correções de fechamentos antigos.
 */
export const owedCents = (input: { bond: Bond; shareCents: number; rentCents: number; adjustCents?: number }): number =>
  (input.bond === "rent" ? -input.rentCents : input.shareCents) + (input.adjustCents ?? 0);

/** Valor sempre ≥ 0 com a direção certa: se o ajuste inverter o saldo, a direção inverte. */
export function lineTotal(input: {
  bond: Bond;
  shareCents: number;
  rentCents: number;
  adjustCents: number;
}): { totalCents: number; direction: Direction } {
  const owed = owedCents(input);
  return { totalCents: Math.abs(owed), direction: owed >= 0 ? "pay" : "receive" };
}
