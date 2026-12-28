import { forecastCents, receivedCents } from "@/features/appointments/core";
import { splitTotal } from "@/features/appointments/pricing";
import type { Status } from "@/features/appointments/schema";

type Part = { name: string; cents: number };
type Row = {
  priceCents: number;
  status: Status;
  serviceName: string;
  /** Serviços do atendimento com o valor cheio de cada um (json do banco; null nos antigos). */
  serviceParts?: Part[] | string | null;
  /** Já pago (sinal ou adiantado), do extrato da carteira */
  paidCents?: number;
};

/** Um atendimento com escova + hidratação conta nas duas fatias, cada uma com a parte dela do total. */
function partsOf(r: Row): Part[] {
  const parts = typeof r.serviceParts === "string" ? (JSON.parse(r.serviceParts) as Part[]) : r.serviceParts;
  return parts?.length ? splitTotal(r.priceCents, parts) : [{ name: r.serviceName, cents: r.priceCents }];
}

export type Slice = { name: string; cents: number };

/** A pizza só serve para ver a divisão de relance: até 5 serviços e o resto junto em "Outros". */
export const MAX_SLICES = 6;

/** Já ordenadas da maior para a menor: até 5 fatias e o resto junto em "Outros". */
export function topSlices(sorted: Slice[]): Slice[] {
  return sorted.length <= MAX_SLICES
    ? sorted
    : [
        ...sorted.slice(0, MAX_SLICES - 1),
        { name: "Outros", cents: sorted.slice(MAX_SLICES - 1).reduce((s, x) => s + x.cents, 0) },
      ];
}

const bySlice = (rows: Row[]) => {
  const byService = new Map<string, number>();
  for (const r of rows)
    for (const p of partsOf(r)) byService.set(p.name, (byService.get(p.name) ?? 0) + p.cents);
  return topSlices(
    [...byService]
      .map(([name, cents]) => ({ name, cents }))
      .sort((a, b) => b.cents - a.cents),
  );
};

/**
 * Ganho do período: o recebido vem dos concluídos, o previsto soma o que ainda não faltou.
 * `pending` (a receber) é o que falta entrar dos atendimentos ainda não concluídos: o valor menos o sinal ou
 * adiantado já pago.
 * `forecastSlices` divide o previsto por serviço: a pizza usa quando ainda não há nada concluído.
 */
export function summarize(rows: Row[]) {
  const done = rows.filter((r) => r.status === "done");
  const received = receivedCents(rows);
  return {
    received,
    forecast: forecastCents(rows),
    pending: rows
      .filter((r) => r.status !== "done" && r.status !== "no_show")
      .reduce((t, r) => t + Math.max(0, r.priceCents - (r.paidCents ?? 0)), 0),
    doneCount: done.length,
    averageCents: done.length ? Math.round(received / done.length) : 0,
    slices: bySlice(done),
    forecastSlices: bySlice(rows.filter((r) => r.status !== "no_show" && r.priceCents > 0)),
  };
}

/** Ganhos e saldo somam os produtos vendidos. A compra da mercadoria já é despesa: o custo não desconta de novo. */
export function withSales(servicesCents: number, productsCents: number, spentCents: number) {
  const earnedCents = servicesCents + productsCents;
  return { servicesCents, productsCents, earnedCents, balanceCents: earnedCents - spentCents };
}
