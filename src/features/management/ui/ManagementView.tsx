import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { ManagementView as View } from "../load";
import { periodPhrase, type PeriodKey } from "../period";
import { FreeHeat } from "./FreeHeat";
import { PeriodChips } from "./PeriodChips";
import { ProList } from "./ProList";
import { Stat, brl, pct } from "./Stat";

/**
 * Gestão (prancha telas 2 e 4). Um número grande: "a pagar à equipe" para a dona com a comissão ligada, senão a
 * ocupação do salão. Celular: chips, cartão de vidro, por profissional e dica. Desktop (≥ 1280): a tabela ao lado
 * do mapa de horários; tablet empilha. Os valores em R$ já chegam null para quem não pode ver (o loader decide).
 */
export function ManagementView({ view, owner, periodKey }: { view: View; owner: boolean; periodKey: PeriodKey }) {
  const { totals, seeMoney } = view;
  const phrase = periodPhrase(view.period.label);
  const big =
    seeMoney && totals.toPayCents != null
      ? { label: `A pagar à equipe ${phrase}`, value: brl(totals.toPayCents) }
      : { label: `Ocupação do salão ${phrase}`, value: pct(totals.occupancyPct) };
  const minis = seeMoney
    ? [
        { value: pct(totals.occupancyPct), label: "ocupação" },
        { value: String(totals.appointments), label: "atendimentos" },
        { value: pct(totals.noShowPct), label: "faltas" },
      ]
    : [
        { value: String(totals.appointments), label: "atendimentos" },
        { value: pct(totals.noShowPct), label: "faltas" },
        { value: String(totals.newClients), label: "clientes novos" },
      ];

  return (
    <div className="grid min-w-0 grid-cols-1 gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <PeriodChips current={periodKey} label={view.period.label} from={view.period.from} to={view.period.to} />
        {seeMoney ? (
          // A folha de exportar (PDF e planilha) entra aqui na Task 7
          <button
            type="button"
            className="btn-glass ml-auto flex min-h-11 items-center gap-2 rounded-full px-4 font-bold"
          >
            <Icon name="download" size={18} />
            Exportar
          </button>
        ) : null}
      </div>

      <section
        aria-label="Resumo"
        className="glass grid grid-cols-1 gap-4 rounded-[1.75rem] px-5 py-4 md:grid-cols-4 md:items-end md:px-6"
      >
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">{big.label}</p>
          <p className="text-4xl font-bold tabular-nums text-primary-text">{big.value}</p>
        </div>
        <div className="grid grid-cols-3 gap-2 md:contents">
          {minis.map((m) => (
            <Stat key={m.label} value={m.value} label={m.label} />
          ))}
        </div>
      </section>

      {owner && !view.commissionEnabled ? (
        <Link href="/recursos" className="px-1 text-sm font-bold text-primary-text underline-offset-2 hover:underline">
          Ligue a comissão em Recursos para fechar o pagamento da equipe
        </Link>
      ) : null}

      <div className="grid min-w-0 grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] xl:items-start">
        <ProList pros={view.pros} seeMoney={seeMoney} owner={owner} />
        <div className="grid min-w-0 grid-cols-1 gap-4">
          <FreeHeat heat={view.heat} />
          {view.tip ? (
            <aside className="glass flex items-center gap-3 rounded-[1.75rem] px-5 py-3">
              <span className="grid size-10 shrink-0 place-items-center rounded-full bg-soft text-primary-text">
                <Icon name="clock" size={20} />
              </span>
              <p className="min-w-0 flex-1 text-sm font-semibold">
                <b>Sobra horário</b> <span>{view.tip.label}</span>
              </p>
              <Link href="/vagas" className="flex min-h-11 items-center text-sm font-bold text-primary-text">
                Vagas ›
              </Link>
            </aside>
          ) : null}
        </div>
      </div>
    </div>
  );
}
