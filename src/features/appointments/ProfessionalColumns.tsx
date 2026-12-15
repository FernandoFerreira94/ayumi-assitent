import type { CSSProperties, ReactNode } from "react";
import { brl } from "@/features/management/ui/Stat";
import { isServiceColor } from "@/features/services/catalog";
import { Dot } from "@/features/team/Dot";
import { byDay, dayHeading, type DepositItem, type ProColumn } from "./deposit-list";

const countLabel = (n: number) => (n === 0 ? "Nenhum no período" : n === 1 ? "1 atendimento" : `${n} atendimentos`);

/** Segunda linha do total: o sinal que já entrou; sem ele, o que está pedido. */
function signal(c: ProColumn<DepositItem>): { text: string; tone: string } | null {
  if (c.depositCents > 0) return { text: `${brl(c.depositCents)} de sinal`, tone: "text-ok" };
  if (c.requestedCents > 0) return { text: `${brl(c.requestedCents)} pedido`, tone: "text-wait" };
  return null;
}

/**
 * Agendamentos lado a lado, uma coluna por profissional (tablet e desktop). Quem não tem nada no período continua
 * aparecendo, para o dono ver quem tem vaga. Rola para o lado quando não cabe.
 */
export function ProfessionalColumns<T extends DepositItem>({
  columns,
  now,
  hideMoney,
  renderRow,
}: {
  columns: ProColumn<T>[];
  now: Date;
  hideMoney: boolean;
  /** A linha da lista (um `<li>`), sem a bolinha: a coluna já diz quem atende. */
  renderRow: (x: T) => ReactNode;
}) {
  return (
    <div className="-mx-1 -mb-5 flex items-start gap-3.5 overflow-x-auto px-1 pb-5 pt-0.5">
      {columns.map((c) => {
        const color = isServiceColor(c.pro.color) ? `var(--svc-${c.pro.color})` : "var(--primary)";
        const sub = signal(c);
        return (
          <section key={c.pro.id} aria-label={c.pro.name} className="grid w-[282px] shrink-0 content-start gap-2.5">
            <div
              style={{ "--c": color } as CSSProperties}
              className="flex items-center gap-2.5 rounded-[20px] border-t-[3px] border-(--c) bg-white/80 px-3 py-2.5 [box-shadow:var(--card-shadow)]"
            >
              <Dot name={c.pro.name} color={c.pro.color} size="sm" />
              <div className="min-w-0 flex-1">
                <h2 className="truncate text-[15px] font-bold">{c.pro.name}</h2>
                <p className="text-xs font-semibold text-muted">{countLabel(c.count)}</p>
              </div>
              {hideMoney ? null : (
                <p className={`shrink-0 text-right text-sm font-bold tabular-nums ${c.cents === 0 ? "text-muted" : ""}`}>
                  {brl(c.cents)}
                  {sub ? <span className={`block text-[11px] ${sub.tone}`}>{sub.text}</span> : null}
                </p>
              )}
            </div>

            {c.items.length === 0 ? (
              <div className="rounded-[18px] border-[1.5px] border-dashed border-[#d9d3ee] px-3.5 py-[22px] text-center text-[13px] font-semibold text-muted">
                <b className="mb-0.5 block text-sm text-fg">Agenda livre</b>
                Nada marcado nesse período.
              </div>
            ) : (
              byDay(c.items).map((d) => (
                <div key={d.date} className="grid grid-cols-[minmax(0,1fr)] gap-2.5">
                  <h3 className="px-1.5 pt-1 text-xs font-bold uppercase tracking-wider text-muted">
                    {dayHeading(d.date, now)} · {d.items.length}
                  </h3>
                  <ul className="divide-y divide-line rounded-[18px] bg-white/80 px-1.5 py-0.5 [box-shadow:var(--card-shadow)]">
                    {d.items.map(renderRow)}
                  </ul>
                </div>
              ))
            )}
          </section>
        );
      })}
    </div>
  );
}
