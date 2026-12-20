import Link from "next/link";
import { Icon, type IconName, type Tint } from "@/components/ui/Icon";
import { MyClosings } from "@/features/payroll/ui/MyClosings";
import { MyReceiptsCard } from "@/features/payroll/ui/team/MyReceiptsCard";
import { payoutLine } from "@/features/team/payout";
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
 * Faltas: a variação em pontos percentuais sobre o período anterior. Menos faltas é bom (verde), mais é ruim
 * (vermelho); a seta diz o mesmo sem depender da cor. Sem o período anterior ou igual: sem linha.
 */
function noShowTrend(now: number | null, prev: number | null, prevLabel: string) {
  if (now == null || prev == null || now === prev) return null;
  const pts = Math.abs(now - prev);
  const unit = pts === 1 ? "ponto" : "pontos";
  return now < prev
    ? { text: `▼ ${pts} ${unit} sobre ${prevLabel}`, tone: "text-ok" }
    : { text: `▲ ${pts} ${unit} sobre ${prevLabel}`, tone: "text-fail" };
}

/**
 * Meus números (prancha tela 3): só o que é dela. Um número grande: a parte dela em verde (CLT e parceria), o
 * aluguel do período em âmbar (aluguel) ou, sem a comissão ligada, o que a CLT trouxe ao estúdio (lavanda) ou a
 * ocupação da parceria (nenhum R$ dela). Embaixo, os horários dela
 * com atalho para o Expediente e, se houver, as clientes na hora de voltar. Desktop: coluna central `max-w-2xl`.
 */
export function MyNumbersView({
  data,
  prevLabel,
  periodKey,
  openClosingId = null,
  chipLabels,
}: {
  data: MyNumbers;
  /** Rótulo do período de comparação ("novembro", "o período anterior") */
  prevLabel: string;
  periodKey: PeriodKey;
  /** `?fechamento=<id>` (aviso de fechamento): abre a folha desse fechamento */
  openClosingId?: string | null;
  /** Fechamento da equipe: rótulos dos dois primeiros chips (período em aberto e "Anterior") */
  chipLabels?: { current: string; previous: string };
}) {
  const phrase = periodPhrase(data.period.label);
  const rent = data.bond === "rent";
  const money = data.showMoney && (rent ? data.rentCents : data.shareCents) != null;
  // CLT sem comissão: o que ela trouxe ao estúdio. Lavanda, porque não é dinheiro dela (verde é a parte)
  const brought = !money ? data.broughtCents : null;
  const big =
    brought != null
      ? { label: `Você trouxe ao estúdio ${phrase}`, value: brl(brought), tone: "text-primary-text" }
      : !money
        ? { label: `Sua ocupação ${phrase}`, value: pct(data.occupancyPct), tone: "text-primary-text" }
        : rent
      ? { label: `Seu aluguel ${phrase}`, value: brl(data.rentCents!), tone: "text-wait" }
      : { label: `Sua parte ${phrase}`, value: brl(data.shareCents!), tone: "text-ok" };
  // A variação é da parte; no aluguel o número grande é outro, então não entra
  const trend =
    brought != null
      ? variation(brought, data.prevBroughtCents, prevLabel)
      : money && !rent
        ? variation(data.shareCents, data.prevShareCents, prevLabel)
        : null;
  // A ocupação só sai dos números pequenos quando ela já é o número grande
  const occBig = !money && brought == null;
  const minis: { value: string; label: string; hint: ReturnType<typeof noShowTrend>; icon: IconName; tint: Tint }[] = [
    { value: String(data.appointments), label: "atendimentos", hint: null, icon: "calendar", tint: "blue" },
    ...(occBig
      ? []
      : [{ value: pct(data.occupancyPct), label: "ocupação", hint: null, icon: "percent" as const, tint: "teal" as const }]),
    {
      value: pct(data.noShowPct),
      label: "faltas",
      hint: noShowTrend(data.noShowPct, data.prevNoShowPct, prevLabel),
      icon: "userX",
      tint: "pink",
    },
  ];

  return (
    <div className="mx-auto grid w-full min-w-0 max-w-2xl grid-cols-1 gap-4">
      <p className="flex items-center gap-2 rounded-2xl bg-soft px-4 py-2.5 text-sm font-semibold text-muted">
        <Icon name="lock" size={16} />
        <span>Aqui você vê só os seus números. O caixa do salão fica com a dona.</span>
      </p>

      <PeriodChips
        basePath="/meus-numeros"
        current={periodKey}
        label={data.period.label}
        from={data.period.from}
        to={data.period.to}
        labels={chipLabels}
      />

      <section aria-label="Resumo" className="glass grid grid-cols-1 gap-4 rounded-[1.75rem] px-5 py-4 md:px-6">
        <div className="min-w-0">
          <p className="text-xs font-bold uppercase tracking-wide text-muted">{big.label}</p>
          <p className={`text-4xl font-bold tabular-nums ${big.tone}`}>{big.value}</p>
          {trend ? <p className={`text-sm font-bold ${trend.tone}`}>{trend.text}</p> : null}
          {brought === 0 ? (
            <p className="text-sm font-semibold text-muted">Cada atendimento concluído entra aqui no mesmo dia.</p>
          ) : null}
        </div>
        <div className={`grid gap-2 ${minis.length === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
          {minis.map((m) => (
            <Stat key={m.label} value={m.value} label={m.label} hint={m.hint} icon={m.icon} tint={m.tint} />
          ))}
        </div>
      </section>

      {data.receipts ? <MyReceiptsCard receipts={data.receipts} /> : null}

      {data.closings ? (
        <MyClosings closings={data.closings} today={data.today} initialId={openClosingId} extra={data.openedClosing} />
      ) : null}

      <section aria-labelledby="meus-horarios" className="grid gap-2">
        <div className="flex items-center justify-between px-1">
          <h2 id="meus-horarios" className="text-base font-bold">
            Meus horários
          </h2>
          <Link href="/ajustes/expediente" className="flex min-h-11 items-center text-sm font-bold text-primary-text">
            {data.bond === "employee" ? "Ver ›" : "Editar ›"}
          </Link>
        </div>
        <div className="glass rounded-[1.75rem] px-5 py-4 text-sm font-semibold">
          <p className="text-muted">{data.hoursSummary}</p>
          {data.nextOff ? <p className="font-bold">Próxima folga marcada: {ddmm(data.nextOff)}</p> : null}
        </div>
      </section>

      {/* Quem aluga cadastra o próprio Pix em "Meus recebimentos" */}
      {data.showMoney && !data.receipts ? (
        <section aria-labelledby="como-recebo" className="grid gap-2">
          <h2 id="como-recebo" className="px-1 text-base font-bold">
            Como recebo
          </h2>
          <div className="glass rounded-[1.75rem] px-5 py-4 text-sm font-semibold">
            <p className="font-bold">{data.payout ? payoutLine(data.payout) : "Ainda não definido"}</p>
            <p className="text-muted">Para mudar, fale com a dona do estabelecimento.</p>
          </div>
        </section>
      ) : null}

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
