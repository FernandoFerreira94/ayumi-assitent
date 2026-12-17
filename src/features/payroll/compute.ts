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
  /** Recebido de clientes que caiu na conta do salão (só pesa no aluguel) */
  heldCents: number;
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
 * Quanto o salão deve à profissional, com sinal (regra única: Gestão e fechamento). Funcionária e parceira = parte +
 * ajuste. Aluguel = o que o salão segurou dela − aluguel + ajuste (os serviços são dela; o resto já caiu na conta dela).
 */
export const owedCents = (input: {
  bond: Bond;
  shareCents: number;
  rentCents: number;
  heldCents: number;
  adjustCents?: number;
}): number =>
  (input.bond === "rent" ? input.heldCents - input.rentCents : input.shareCents) + (input.adjustCents ?? 0);

/** Valor sempre ≥ 0 com a direção certa: se o ajuste inverter o saldo, a direção inverte. */
export function lineTotal(input: Required<Parameters<typeof owedCents>[0]>): { totalCents: number; direction: Direction } {
  const owed = owedCents(input);
  return { totalCents: Math.abs(owed), direction: owed >= 0 ? "pay" : "receive" };
}
