import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";

/** Financeiro: o caixa do mês em três números. Quem falta pagar se resolve em Pagamentos > A receber. */
export function CashSummary({
  cashCents,
  toPayCents,
  toPayCount,
  advanceCents,
  month,
}: {
  /** Dinheiro que entrou no mês (pagamentos − devoluções, pela data em que entrou) */
  cashCents: number;
  toPayCents: number;
  toPayCount: number;
  advanceCents: number;
  month: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-2 text-sm">
      <div className="col-span-2 rounded-2xl bg-ok-bg px-4 py-3">
        <p className="text-xs font-bold text-ok">Entrou no caixa</p>
        <p className="text-2xl font-bold tabular-nums text-ok">{formatBRL(cashCents)}</p>
        <p className="text-xs font-semibold text-muted">Pagamentos do mês, pela data em que o dinheiro entrou</p>
      </div>
      <Link href={`/pagamentos?aba=receber&m=${month}`} className="rounded-2xl bg-soft px-3 py-2 active:opacity-70">
        <span className="flex items-center justify-between gap-1 text-xs font-bold text-muted">
          A receber
          <Icon name="arrowRight" size={14} className="text-primary-text" />
        </span>
        <span className="block text-lg font-bold tabular-nums">{formatBRL(toPayCents)}</span>
        <span className="block text-xs font-semibold text-muted">
          {toPayCount} {toPayCount === 1 ? "atendimento" : "atendimentos"}
        </span>
      </Link>
      <div className="px-3 py-2">
        <p className="text-xs font-bold text-muted">Adiantado e sinais</p>
        <p className="text-lg font-bold tabular-nums text-ok">{formatBRL(advanceCents)}</p>
      </div>
    </div>
  );
}
