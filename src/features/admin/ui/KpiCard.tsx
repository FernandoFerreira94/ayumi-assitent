import type { ReactNode } from "react";
import { Icon } from "@/components/ui/Icon";
import { HIGHLIGHT, type Highlight } from "./styles";

/** Indicadores lado a lado dentro de um `AdminBlock`. As linhas são bordas das células: a que sobra fica branca. */
export function KpiGrid({ className = "", children }: { className?: string; children: ReactNode }) {
  return <div className={`admin-kpis -ml-px -mt-px grid grid-cols-2 ${className}`}>{children}</div>;
}

/**
 * Número principal do painel: rótulo, valor grande na fonte da marca e uma linha de apoio.
 * `tone` pinta o valor (o que precisa de atenção salta antes de ler); `alert` deixa a linha de apoio vermelha.
 */
export function KpiCard({
  label,
  value,
  note,
  alert,
  tone = "fg",
}: {
  label: string;
  value: string;
  note?: string;
  alert?: boolean;
  tone?: Highlight;
}) {
  return (
    <div className="admin-kpi grid min-w-0 content-start gap-1 border-l border-t border-line p-4">
      <p className="text-sm font-bold text-muted">{label}</p>
      <p className={`font-brand text-[22px] leading-tight tracking-[-0.01em] tabular-nums sm:text-[28px] xl:text-2xl ${HIGHLIGHT[tone]}`}>{value}</p>
      {note ? (
        <p className={`text-xs font-semibold ${alert ? "font-bold text-fail" : "text-muted"}`}>
          {alert ? <Icon name="alert" size={12} className="mr-1 inline align-[-1px]" /> : null}
          {note}
        </p>
      ) : null}
    </div>
  );
}
