import { formatBRL } from "@/lib/dates";
import type { TeamFinanceView, TeamPro } from "../core";
import { proName, solidColor } from "./shared";

/**
 * Faturado por semana: empilhado por profissional em Todos; na profissional, a cor dela e a média da equipe
 * tracejada. O desenho é decorativo: a tabela escondida diz os mesmos números.
 */
export function WeeklyBars({ view, pro }: { view: TeamFinanceView; pro: TeamPro | null }) {
  const series = pro ? [pro] : view.pros.filter((p) => p.weeks.some(Boolean));
  const avg = pro ? view.teamWeekAvg : null;
  const totals = view.weekLabels.map((_, i) => series.reduce((sum, p) => sum + (p.weeks[i] ?? 0), 0));
  const max = Math.max(1, ...totals, ...(avg ?? []));
  const height = (cents: number) => `${(cents * 100) / max}%`;

  return (
    <div role="img" aria-label="Faturado por semana" className="grid gap-2">
      <ul aria-hidden="true" className="flex flex-wrap gap-x-3 gap-y-1 text-xs font-semibold text-muted">
        {series.map((p) => (
          <li key={p.professionalId} className="flex items-center gap-1">
            <span className="size-2.5 rounded-sm" style={{ background: solidColor(p.color) }} />
            {proName(p)}
          </li>
        ))}
        {avg ? <li>- - média da equipe</li> : null}
      </ul>
      <div aria-hidden="true" className="flex h-36 items-stretch gap-3">
        {view.weekLabels.map((label, i) => (
          <div key={label} className="flex flex-1 flex-col items-center gap-1">
            <div className="relative flex w-full max-w-10 flex-1 flex-col-reverse overflow-hidden rounded-t-lg">
              {series.map((p) => (
                <span
                  key={p.professionalId}
                  title={`${proName(p)}: ${formatBRL(p.weeks[i] ?? 0)}`}
                  style={{ height: height(p.weeks[i] ?? 0), background: solidColor(p.color) }}
                />
              ))}
              {avg ? (
                <span
                  className="absolute inset-x-0 border-t-2 border-dashed border-muted"
                  style={{ bottom: height(avg[i] ?? 0) }}
                />
              ) : null}
            </div>
            <span className="text-xs font-semibold text-muted">{label}</span>
          </div>
        ))}
      </div>
      <table className="sr-only">
        <caption>Faturado por semana</caption>
        <tbody>
          {view.weekLabels.map((label, i) => (
            <tr key={label}>
              <th scope="row">Dias {label}</th>
              <td>{formatBRL(totals[i] ?? 0)}</td>
              {avg ? <td>média da equipe {formatBRL(avg[i] ?? 0)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
