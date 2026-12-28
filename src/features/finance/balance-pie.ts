/**
 * Divisão dos ganhos do mês entre sobra e despesa (bruto, igual ao saldo do cartão).
 * "over" = despesas maiores que os ganhos: pizza não desenha saldo negativo.
 */
export function balancePie(receivedCents: number, spentCents: number) {
  const overCents = Math.max(0, spentCents - receivedCents);
  const leftCents = Math.max(0, receivedCents - spentCents);
  if (overCents > 0) return { state: "over" as const, leftCents, leftPct: 0, spentPct: 100, overCents };
  if (receivedCents <= 0) return { state: "empty" as const, leftCents, leftPct: 0, spentPct: 0, overCents };
  let spentPct = Math.round((spentCents / receivedCents) * 100);
  // O arredondamento nunca esconde uma das partes
  if (spentCents > 0 && leftCents > 0) spentPct = Math.min(99, Math.max(1, spentPct));
  return { state: "split" as const, leftCents, leftPct: 100 - spentPct, spentPct, overCents };
}
