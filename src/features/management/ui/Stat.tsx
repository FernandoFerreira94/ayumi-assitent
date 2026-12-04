import type { Bond } from "@/features/team/terms";

const BRL = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/** "R$ 6.082": na Gestão os valores são resumo, sem centavos (o detalhe fica na Equipe e no Financeiro). */
export const brl = (cents: number) => BRL.format(Math.round(cents / 100));

/** "78%"; null (sem expediente ou sem atendimento encerrado) vira "—", nunca 0% nem 100% falso. */
export const pct = (v: number | null) => (v == null ? "—" : `${v}%`);

export const BOND_LABEL: Record<Bond, string> = { employee: "CLT", partner: "Parceria", rent: "Aluguel" };

/** Número pequeno com o rótulo embaixo (os 3 do cartão e os da folha). */
export function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0">
      <b className="block truncate text-lg font-bold tabular-nums">{value}</b>
      <span className="block text-xs font-semibold text-muted">{label}</span>
    </div>
  );
}

/** Barrinha de ocupação (decorativa: o número vem sempre escrito ao lado). */
export function OccBar({ value }: { value: number | null }) {
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-soft">
      <span className="block h-full rounded-full bg-primary" style={{ width: `${value ?? 0}%` }} />
    </span>
  );
}
