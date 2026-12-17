import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { exactMoney, fullDate, loadReceipt, longPeriod, paidLine } from "@/features/payroll/receipt-view";
import { signedMoney } from "@/features/payroll/format";
import { formatTime } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";
import { PrintOnMount } from "../../../../gestao/imprimir/PrintOnMount";

export const metadata: Metadata = { title: "Recibo de pagamento" };

const PRINT_CSS = `
@page { size: A4; margin: 14mm; }
@media print {
  html, body { background: #fff !important; }
  .status-fill { display: none !important; }
  .print-sheet { box-shadow: none !important; padding: 0 !important; max-width: none !important; }
}`;

const BOND_TEXT = { employee: "Funcionária (comissão)", partner: "Parceria", rent: "Aluguel de espaço" } as const;

const row = "flex items-baseline justify-between gap-4 border-t border-line py-2";

/**
 * Recibo de pagamento (prancha 3c): página de impressão, sem menu, que abre o "Salvar como PDF" do aparelho.
 * Fica fora do grupo (app), como a Gestão para imprimir. A dona abre o de qualquer profissional; a profissional só o
 * dela; gerente, outro salão e id inexistente caem no mesmo 404.
 */
export default async function ReciboPage({ params }: PageProps<"/fechamentos/[id]/recibo/[professionalId]">) {
  await connection(); // "Gerado em" depende de agora
  const me = await requireTenant();
  const { id, professionalId } = await params;
  const r = await loadReceipt(me, id, professionalId);
  if (!r) notFound();

  const { salon, closing, line: l } = r;
  const rent = l.bond === "rent"; // direction=receive também ocorre com desconto maior que a parte (sem aluguel)
  const toSettle = l.direction === "receive" && !rent;
  const paid = paidLine(l);
  const now = new Date();

  return (
    <main className="print-sheet mx-auto grid max-w-2xl gap-5 bg-surface px-6 py-8 text-fg">
      <style>{PRINT_CSS}</style>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-muted">{salon}</p>
          <h1 className="text-2xl font-bold">Recibo de pagamento</h1>
        </div>
        <PrintOnMount />
      </header>

      <section aria-label="Resumo" className="text-sm font-semibold">
        <div className={row}>
          <span className="text-muted">Profissional</span>
          <b>{l.name}</b>
        </div>
        <div className={row}>
          <span className="text-muted">Período</span>
          <b>{longPeriod(closing.period)}</b>
        </div>
        <div className={row}>
          <span className="text-muted">Vínculo</span>
          <b>{BOND_TEXT[l.bond]}</b>
        </div>
        {rent ? null : (
          <div className={row}>
            <span className="text-muted">Recebido dos clientes</span>
            <b className="tabular-nums">
              {exactMoney(l.receivedCents)} ({l.appointments} {l.appointments === 1 ? "atendimento" : "atendimentos"})
            </b>
          </div>
        )}
        <div className={row}>
          <span className="text-muted">{rent ? "Aluguel do período" : "Parte da profissional"}</span>
          <b className="tabular-nums">{exactMoney(rent ? l.rentCents : l.shareCents)}</b>
        </div>
        <div className={row}>
          <span className="text-muted">Ajustes</span>
          <b className="tabular-nums">{l.adjustCents === 0 ? exactMoney(0) : signedMoney(l.adjustCents)}</b>
        </div>
        {l.adjustments.map((a, i) => (
          <p key={i} className="pb-1 text-right text-xs text-muted">
            {signedMoney(a.amountCents)} · {a.reason}
          </p>
        ))}
        <div className={`${row} text-base`}>
          <span className="font-bold">{rent ? "Total do aluguel" : toSettle ? "A acertar" : "Total pago"}</span>
          <b className="text-lg tabular-nums">{exactMoney(l.totalCents)}</b>
        </div>
        <div className={row}>
          <span className="text-muted">Forma e data</span>
          <b>{paid ?? "Pagamento ainda não registrado"}</b>
        </div>
      </section>

      <div className="mt-10 grid gap-1">
        <div className="border-b border-fg" />
        <p className="text-sm font-semibold text-muted">Assinatura da profissional</p>
      </div>

      <p className="text-xs font-semibold text-muted">
        Gerado pelo Bubbly em {fullDate(now)} às {formatTime(now)}
      </p>
    </main>
  );
}
