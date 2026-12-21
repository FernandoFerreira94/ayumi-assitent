import { suggestedDeposit } from "@/features/wallet/rules";

/**
 * Pedir o sinal depois de agendar ("Pedir sinal" em Mensagens ao cliente). Regras puras, sem banco nem relógio
 * próprio. Vale para horário pendente ou já confirmado (o sinal pedido tarde não muda o status nem vira reserva que expira).
 */
export type DepositRequestRow = {
  status: string;
  startsAt: Date;
  requestedCents: number | null;
  paidCents: number;
  /** O que a cliente deve (já sem a sessão do pacote) */
  owedCents: number;
};

export function canRequestDeposit(a: DepositRequestRow, now: Date): boolean {
  return (
    (a.status === "pending_confirmation" || a.status === "confirmed") && a.startsAt > now && !a.requestedCents && a.paidCents === 0 && a.owedCents > 0
  );
}

/** Valor digitado aceito: centavos inteiros, acima de zero e até o que a cliente deve. */
export function validDepositCents(cents: unknown, owedCents: number): cents is number {
  return typeof cents === "number" && Number.isInteger(cents) && cents > 0 && cents <= owedCents;
}

/** Valor sugerido (a % de Ajustes › Pagamentos, como no agendar) e o máximo; null = não dá para pedir. */
export function depositOffer(
  a: DepositRequestRow,
  pct: number,
  now: Date,
): { suggestedCents: number; maxCents: number } | null {
  if (!canRequestDeposit(a, now)) return null;
  return { suggestedCents: suggestedDeposit(a.owedCents, pct), maxCents: a.owedCents };
}
