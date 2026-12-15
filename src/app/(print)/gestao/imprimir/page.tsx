import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { getMenuData } from "@/components/nav/menu-data";
import { exportSubtitle } from "@/features/management/core";
import { loadManagement } from "@/features/management/load";
import { periodPhrase, resolvePeriod } from "@/features/management/period";
import { Settlement } from "@/features/management/ui/ProList";
import { BOND_LABEL, brl, pct } from "@/features/management/ui/Stat";
import { canSeeMoney } from "@/features/team/access";
import { todayStr } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";
import { PrintOnMount } from "./PrintOnMount";

export const metadata: Metadata = { title: "Gestão para imprimir" };

/** Papel branco, sem sombras nem vidro; margens da folha A4. */
const PRINT_CSS = `
@page { size: A4; margin: 14mm; }
@media print {
  html, body { background: #fff !important; }
  .status-fill { display: none !important; }
  .print-sheet { box-shadow: none !important; padding: 0 !important; max-width: none !important; }
  .print-sheet tr { break-inside: avoid; }
}`;

const cell = "px-3 py-2";

/**
 * Exportar › PDF (prancha tela 2c): a tabela do desktop e os totais da Gestão numa página sem menu, que abre a
 * impressão ao montar (o "Salvar como PDF" do navegador). Fora do grupo (app) para não trazer menu, barra e folhas.
 * Mesmo `?p=` da Gestão e `?profissional=<id>` opcional. Só a dona; os outros voltam à Gestão. Com a comissão
 * desligada (`view.seeMoney` falso) sai sem nenhuma coluna nem total em dinheiro.
 */
export default async function GestaoImprimirPage({ searchParams }: PageProps<"/gestao/imprimir">) {
  await connection(); // o mês padrão depende de hoje
  const me = await requireTenant();
  if (!canSeeMoney(me.role)) redirect("/gestao");

  const { p, profissional } = await searchParams;
  const period = resolvePeriod(typeof p === "string" ? p : undefined, todayStr());
  const [view, { studioName }] = await Promise.all([loadManagement(me, period.range, period.label), getMenuData()]);

  const only = typeof profissional === "string" ? profissional : null;
  const pros = only ? view.pros.filter((x) => x.professionalId === only) : view.pros;
  const { totals, seeMoney } = view;

  return (
    <main className="print-sheet mx-auto grid max-w-4xl gap-5 bg-surface px-6 py-8 text-fg">
      <style>{PRINT_CSS}</style>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-muted">{studioName ?? "Gestão"}</p>
          <h1 className="text-2xl font-bold">Gestão {periodPhrase(view.period.label)}</h1>
          <p className="text-sm font-semibold text-muted">{exportSubtitle(seeMoney)}</p>
        </div>
        <PrintOnMount />
      </header>

      {only ? null : (
        <section aria-label="Resumo" className="grid grid-cols-2 gap-4 rounded-2xl border border-line px-5 py-4 sm:grid-cols-5">
          {[
            ...(seeMoney
              ? [{ value: totals.toPayCents != null ? brl(totals.toPayCents) : "—", label: "a pagar à equipe" }]
              : []),
            { value: pct(totals.occupancyPct), label: "ocupação" },
            { value: String(totals.appointments), label: "atendimentos" },
            { value: pct(totals.noShowPct), label: "faltas" },
            { value: String(totals.newClients), label: "clientes novos" },
          ].map((s) => (
            <div key={s.label}>
              <b className="block text-lg font-bold tabular-nums">{s.value}</b>
              <span className="block text-xs font-semibold text-muted">{s.label}</span>
            </div>
          ))}
        </section>
      )}

      <table className="w-full text-left text-sm">
        <thead>
          <tr className="text-xs font-bold uppercase tracking-wide text-muted">
            <th className="py-2 pr-3">Profissional</th>
            <th className={`${cell} text-right`}>Atend.</th>
            <th className={`${cell} text-right`}>Ocupação</th>
            <th className={`${cell} text-right`}>Faltas</th>
            {seeMoney ? <th className={`${cell} text-right`}>Recebido</th> : null}
            <th className={cell}>Vínculo</th>
            {seeMoney ? <th className="py-2 pl-3 text-right">Acerto</th> : null}
          </tr>
        </thead>
        <tbody>
          {pros.map((x) => (
            <tr key={x.professionalId} className="border-t border-line font-semibold">
              <td className="py-2 pr-3 font-bold">{x.name}</td>
              <td className={`${cell} text-right tabular-nums`}>{x.appointments}</td>
              <td className={`${cell} text-right tabular-nums`}>{pct(x.occupancyPct)}</td>
              <td className={`${cell} text-right tabular-nums`}>{pct(x.noShowPct)}</td>
              {seeMoney ? (
                <td className={`${cell} text-right tabular-nums`}>
                  {x.receivedCents != null ? brl(x.receivedCents) : "—"}
                </td>
              ) : null}
              <td className={`${cell} text-muted`}>{x.isOwner ? "Responsável" : BOND_LABEL[x.bond]}</td>
              {seeMoney ? (
                <td className="py-2 pl-3 text-right tabular-nums">
                  <Settlement p={x} />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {pros.length === 0 ? <p className="text-sm font-semibold text-muted">Nenhuma profissional neste filtro.</p> : null}
    </main>
  );
}
