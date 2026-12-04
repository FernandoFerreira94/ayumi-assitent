import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import type { MyNumbers } from "../load";
import { ddmm, periodPhrase, type PeriodKey } from "../period";
import { PeriodChips } from "./PeriodChips";
import { Stat, brl, pct } from "./Stat";

/**
 * "▲ R$ 310 sobre novembro": só com a parte anterior maior que zero e diferente da atual. A parte subir é bom para
 * ela (verde, `text-ok`); cair é ruim (vermelho, `text-fail`). A seta diz o mesmo sem depender da cor.
 */
function variation(share: number | null, prev: number | null, prevLabel: string) {
  if (share == null || !prev || share === prev) return null;
  const diff = brl(Math.abs(share - prev));
  return share > prev
    ? { text: `▲ ${diff} sobre ${prevLabel}`, tone: "text-ok" }
    : { text: `▼ ${diff} abaixo de ${prevLabel}`, tone: "text-fail" };
}

/**
 * Meus números (prancha tela 3): só o que é dela. Um número grande: a parte dela em verde (CLT e parceria), o
 * aluguel do período em âmbar (aluguel) ou, sem a comissão ligada, a ocupação (nenhum R$). Embaixo, os horários dela
 * com atalho para o Expediente e, se houver, as clientes na hora de voltar. Desktop: coluna central `max-w-2xl`.
 */
export function MyNumbersView({
  data,
  prevLabel,
  periodKey,
}: {
  data: MyNumbers;
  /** Rótulo do período de comparação ("novembro", "o período anterior") */
  prevLabel: string;
  periodKey: PeriodKey;
}) {
  const phrase = periodPhrase(data.period.label);
  const rent = data.bond === "rent";
  const money = data.showMoney && (rent ? data.rentCents : data.shareCents) != null;
  const big = !money
    ? { label: `Sua ocupação ${phrase}`, value: pct(data.occupancyPct), tone: "text-primary-text" }
    : rent
      ? { label: `Seu aluguel ${phrase}`, value: brl(data.rentCents!), tone: "text-wait" }
      : { label: `Sua parte ${phrase}`, value: brl(data.shareCents!), tone: "text-ok" };
  // A variação é da parte; no aluguel o número grande é outro, então não entra
  const trend = money && !rent ? variation(data.shareCents, data.prevShareCents, prevLabel) : null;
  const minis = [
    { value: String(data.appointments), label: "atendimentos" },
    ...(money ? [{ value: pct(data.occupancyPct), label: "ocupação" }] : []),
    { value: pct(data.noShowPct), label: "faltas" },
  ];

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-2xl grid-cols-1 gap-4">
      <p className="flex items-center gap-2 rounded-2xl bg-soft px-4 py-2.5 text-sm font-semibold text-muted">
        <Icon name="lock" size={16} />
        <span>Você vê só o seu. O caixa do salão fica com a dona.</span>
      </p>

      <PeriodChips
        basePath="/meus-numeros"
        current={periodKey}
        label={data.period.label}
        from={data.period.from}
        to={data.period.to}
      />

      <section aria-label="Resumo" className="glass grid grid-cols-1 gap-4 rounded-[1.75rem] px-5 py-4 md:px-6">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">{big.label}</p>
          <p className={`text-4xl font-bold tabular-nums ${big.tone}`}>{big.value}</p>
          {trend ? <p className={`text-sm font-bold ${trend.tone}`}>{trend.text}</p> : null}
        </div>
        <div className={`grid gap-2 ${minis.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {minis.map((m) => (
            <Stat key={m.label} value={m.value} label={m.label} />
          ))}
        </div>
      </section>

      <section aria-labelledby="meus-horarios" className="grid gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 id="meus-horarios" className="text-base font-bold">
            Meus horários
          </h2>
          <Link href="/ajustes/expediente" className="flex min-h-11 items-center text-sm font-bold text-primary-text">
            Editar ›
          </Link>
        </div>
        <div className="glass rounded-[1.75rem] px-5 py-4 text-sm font-semibold">
          <p className="text-muted">{data.hoursSummary}</p>
          {data.nextOff ? <p className="font-bold">Próxima folga marcada: {ddmm(data.nextOff)}</p> : null}
        </div>
      </section>

      {data.dueReturns > 0 ? (
        <aside className="glass flex items-center gap-3 rounded-[1.75rem] px-5 py-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-ok-bg text-ok">
            <Icon name="refresh" size={20} />
          </span>
          <p className="min-w-0 flex-1 text-sm font-semibold">
            {data.dueReturns === 1
              ? "1 cliente seu está na hora de voltar"
              : `${data.dueReturns} clientes seus estão na hora de voltar`}
          </p>
          <Link href="/clientes#para-chamar" className="flex min-h-11 items-center text-sm font-bold text-primary-text">
            Chamar ›
          </Link>
        </aside>
      ) : null}
    </div>
  );
}
