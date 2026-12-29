import { formatBRL } from "@/lib/dates";

/** Sinal e adiantamento de atendimento ainda não concluído: não entram no saldo, e a tela diz isso ao lado dele. */
export function DepositsNote({ cents }: { cents: number }) {
  if (cents <= 0) return null;
  return (
    <p className="rounded-2xl bg-soft px-3 py-2 text-sm font-semibold">
      Sinais recebidos <strong className="tabular-nums">{formatBRL(cents)}</strong>
      <span className="block text-xs text-muted">Entram no saldo quando o atendimento for concluído.</span>
    </p>
  );
}
