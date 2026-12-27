import { Tubo } from "@/components/ui/Tubo";
import { Dot } from "@/features/team/Dot";
import { formatBRL } from "@/lib/dates";
import type { TeamFinanceView } from "../core";
import { bondLabel, card, h2, proName, solidColor } from "./shared";

const item = "flex min-h-14 w-full items-center gap-3 rounded-2xl border px-3 py-2 text-left";
const tone = (on: boolean) => (on ? "border-primary/30 bg-soft" : "border-transparent");

/** Profissionais do mês, de quem mais faturou para quem menos. "Todos" só no layout de duas colunas. */
export function TeamList({
  view,
  selected,
  onSelect,
}: {
  view: TeamFinanceView;
  selected: string | null;
  onSelect: (id: string | null) => void;
}) {
  return (
    <section aria-labelledby="equipe-lista" className={`${card} gap-1 px-3`}>
      <h2 id="equipe-lista" className={`${h2} px-3 pb-1`}>
        <span className="lg:hidden">Toque para ver cada uma</span>
        <span className="hidden lg:inline">Profissionais</span>
      </h2>
      <button
        type="button"
        aria-pressed={selected === null}
        onClick={() => onSelect(null)}
        className={`${item} ${tone(selected === null)} max-lg:hidden`}
      >
        <span
          aria-hidden="true"
          className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-white"
        >
          ✦
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">Todos</span>
          <span className="block text-xs font-semibold text-muted">
            {view.pros.length} profissionais · {view.total.services} {view.total.services === 1 ? "atendimento" : "atendimentos"}
          </span>
        </span>
        <span className="font-bold tabular-nums">{formatBRL(view.total.receivedCents)}</span>
      </button>
      {view.pros.map((p) => (
        <button
          key={p.professionalId}
          type="button"
          aria-pressed={selected === p.professionalId}
          onClick={() => onSelect(p.professionalId)}
          className={`${item} ${tone(selected === p.professionalId)}`}
        >
          <Dot name={proName(p)} color={p.color} />
          <span className="min-w-0 flex-1">
            <span className="block truncate font-bold">{proName(p)}</span>
            <span className="block text-xs font-semibold text-muted">
              {bondLabel(p)} · {p.services} atend.
            </span>
            <span aria-hidden="true" className="mt-1 block">
              <Tubo
                fino
                label="Parte do total"
                now={p.sharePct}
                max={100}
                pct={p.sharePct}
                color={solidColor(p.color)}
                roxo={false}
                className="h-1.5 overflow-hidden rounded-full bg-soft"
              />
            </span>
          </span>
          <span className="text-right">
            <span className="block font-bold tabular-nums">{formatBRL(p.receivedCents)}</span>
            <span className="block text-xs font-semibold text-muted">{p.sharePct}%</span>
          </span>
        </button>
      ))}
    </section>
  );
}
