"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Deslize } from "@/components/ui/Deslize";
import { useGlass } from "@/features/glass/useGlass";
import { payoutLine, type Payout } from "@/features/team/payout";
import { QrImage } from "@/features/whatsapp/QrImage";
import { addDays } from "@/lib/dates";
import { closePeriod, payPixCode, removeAdjustment } from "../../actions";
import type { DraftAdjustment } from "../../compute";
import { money, signedMoney } from "../../format";
import { dayLabel } from "../../period";
import { BOND_SHORT, type TeamLine, type TeamRow } from "../../team-view";
import { AdjustmentSheet } from "../AdjustmentSheet";
import { PayrollSheet } from "../PayrollSheet";

const primary = "btn-tint min-h-12 w-full rounded-full font-bold disabled:opacity-60";
const secondary = "btn-glass min-h-12 w-full rounded-full font-bold";

/** Folha de pagamento de uma profissional: a conta, o fechamento do período e o Pix da linha fechada. */
export function PayTeamSheet({
  row,
  payout,
  today,
  waiting,
  open,
  onClose,
  onClosed,
  onPay,
}: {
  row: TeamRow | null;
  payout: Payout | undefined;
  today: string;
  waiting: boolean;
  open: boolean;
  onClose: () => void;
  /** Período fechado: id da linha criada (null quando não havia nada a acertar) */
  onClosed: (lineId: string | null) => void;
  onPay: (line: TeamLine) => void;
}) {
  const title = !row ? "Pagamento" : row.direction === "pay" ? `Pagar ${row.name}` : `Receber de ${row.name}`;
  const description = !row
    ? "Fechamento registrado."
    : `${row.periodLabel} · ${BOND_SHORT[row.bond]}${row.rate ? `, ${row.rate}` : ""}`;
  return (
    <PayrollSheet
      open={open}
      onOpenChange={(o) => {
        if (!o) onClose();
      }}
      title={title}
      description={description}
    >
      {waiting ? (
        <p role="status" className="py-4 text-center text-sm font-semibold text-muted">
          Carregando…
        </p>
      ) : row?.closed ? (
        <ClosedPay key={row.closed.id} line={row.closed} payout={payout} onPay={onPay} />
      ) : row ? (
        <OpenPeriod key={row.professionalId} row={row} today={today} onClosed={onClosed} />
      ) : null}
    </PayrollSheet>
  );
}

function Line({ label, value, strong = false }: { label: React.ReactNode; value: string; strong?: boolean }) {
  return (
    <div
      className={`flex items-baseline justify-between gap-3 py-1 text-sm font-semibold text-muted ${strong ? "mt-1 border-t border-line pt-2 text-base" : ""}`}
    >
      <span className="min-w-0">{label}</span>
      <b className={`shrink-0 tabular-nums ${strong ? "text-xl text-ok" : "text-fg"}`}>{value}</b>
    </div>
  );
}

type Figures = {
  bond: TeamRow["bond"];
  appointments: number;
  receivedCents: number;
  shareCents: number;
  rentCents: number;
  heldCents: number;
};

/** A conta até os ajustes. No aluguel o faturamento é dela: só o que o salão segurou e o aluguel. */
function Summary({ f }: { f: Figures }) {
  if (f.bond === "rent")
    return (
      <>
        {f.heldCents ? <Line label="Recebido pelo salão" value={money(f.heldCents)} /> : null}
        <Line label="Aluguel" value={money(f.rentCents)} />
      </>
    );
  return (
    <>
      <Line
        label={`${f.appointments} ${f.appointments === 1 ? "atendimento recebido" : "atendimentos recebidos"}`}
        value={money(f.receivedCents)}
      />
      <Line label={f.bond === "employee" ? "Comissão" : "Parte dela"} value={money(f.shareCents)} />
    </>
  );
}

const totalLabel = (direction: TeamRow["direction"]) => (direction === "pay" ? "Total a pagar" : "Total a receber");

function OpenPeriod({ row, today, onClosed }: { row: TeamRow; today: string; onClosed: (lineId: string | null) => void }) {
  const router = useRouter();
  const glass = useGlass();
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  // O estado só muda no próximo render: o segundo toque imediato é barrado aqui
  const sending = useRef(false);
  const line = row.draft!;

  /** Devolve se deu certo. */
  async function once(run: () => Promise<boolean>) {
    if (sending.current) return false;
    sending.current = true;
    setBusy(true);
    const ok = await run();
    sending.current = false;
    setBusy(false);
    return ok;
  }

  const close = () =>
    once(async () => {
      const res = await closePeriod({ professionalId: row.professionalId, periodStart: row.period.start }).catch(() => null);
      if (!res) {
        notify.error("NETWORK");
        return false;
      }
      if (!res.ok) {
        notify.error(res.code);
        if (res.code === "ALREADY_CLOSED") {
          onClosed(null);
          router.refresh();
        }
        return false;
      }
      notify.success("Período fechado");
      onClosed(res.data.lineId);
      router.refresh();
      return true;
    });

  const remove = (a: DraftAdjustment) =>
    once(async () => {
      const res = await removeAdjustment(a.id!).catch(() => null);
      if (!res?.ok) {
        notify.error(res ? res.code : "NETWORK");
        return false;
      }
      notify.success("Ajuste removido");
      router.refresh();
      return true;
    });

  if (adding)
    return <AdjustmentSheet professionalId={row.professionalId} name={row.name} onDone={() => setAdding(false)} />;

  const verb = row.direction === "pay" ? "Pagar" : "Receber";
  return (
    <div className="grid gap-3">
      <div>
        <Summary f={line} />
        {line.adjustments.map((a, i) => (
          <Line
            key={a.id ?? i}
            label={
              <>
                Ajuste: {a.reason}
                {a.source === "manual" ? (
                  <button
                    type="button"
                    disabled={busy}
                    aria-label={`Remover ajuste ${a.reason}`}
                    onClick={() => remove(a)}
                    className="ml-1 min-h-11 px-2 text-sm font-bold text-primary-text disabled:opacity-60"
                  >
                    Remover
                  </button>
                ) : null}
              </>
            }
            value={signedMoney(a.amountCents)}
          />
        ))}
        <Line label={totalLabel(row.direction)} value={money(row.totalCents)} strong />
      </div>
      {line.detail.services.length ? (
        <details>
          <summary className="flex min-h-11 cursor-pointer items-center text-sm font-bold text-primary-text">
            Ver atendimentos
          </summary>
          <ul className="text-sm font-semibold text-muted">
            {line.detail.services.map((s) => (
              <li key={s.name}>
                {s.count} × {s.name}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {row.closable ? (
        <>
          {glass && row.totalCents !== 0 ? (
            <Deslize
              andamento="Fechando"
              pronto="Fechado"
              onConfirm={close}
            >
              {`Deslize para ${verb.toLowerCase()}`}
            </Deslize>
          ) : (
            <Botao type="button" disabled={busy} onClick={() => void close()} className={primary}>
              {row.totalCents === 0 ? "Encerrar período" : `${verb} ${money(row.totalCents)}`}
            </Botao>
          )}
          <p className="text-center text-xs font-semibold text-muted">
            Fecha o período. Uma correção depois disso entra no próximo.
          </p>
        </>
      ) : (
        <p className="text-center text-sm font-semibold text-muted">
          Dá para {verb.toLowerCase()} a partir de {dayLabel(addDays(row.period.end, 1), today)}.
        </p>
      )}
      <Botao type="button" onClick={() => setAdding(true)} className={secondary}>
        + Ajuste
      </Botao>
    </div>
  );
}

function ClosedPay({ line, payout, onPay }: { line: TeamLine; payout: Payout | undefined; onPay: (l: TeamLine) => void }) {
  const receive = line.direction === "receive";
  // A linha fechada não guarda o segurado: sai do próprio total gravado (total = segurado − aluguel + ajuste)
  const heldCents =
    line.bond === "rent" ? (receive ? -line.totalCents : line.totalCents) - line.adjustCents + line.rentCents : 0;
  return (
    <div className="grid gap-3">
      <div>
        <Summary f={{ ...line, heldCents }} />
        {line.adjustments.map((a, i) => (
          <Line key={i} label={`Ajuste: ${a.reason}`} value={signedMoney(a.amountCents)} />
        ))}
        <Line label={totalLabel(line.direction)} value={money(line.totalCents)} strong />
      </div>
      {line.totalCents === 0 ? null : receive ? (
        <p className="text-sm font-semibold text-muted">
          {line.name} paga o salão pelo Pix do salão. Quando o dinheiro cair, marque como recebido.
        </p>
      ) : (
        <PixBlock line={line} payout={payout} />
      )}
      <Botao type="button" onClick={() => onPay(line)} className={secondary}>
        {receive ? "Marcar recebido" : "Já paguei: marcar como pago"}
      </Botao>
    </div>
  );
}

type Pix =
  | { state: "loading" }
  | { state: "ok"; code: string; keyMasked: string }
  | { state: "none" }
  | { state: "error" };

/** Pix copia e cola com o valor, montado no servidor; o QR é desenhado no navegador. */
function PixBlock({ line, payout }: { line: TeamLine; payout: Payout | undefined }) {
  const [pix, setPix] = useState<Pix>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [showCode, setShowCode] = useState(false);

  useEffect(() => {
    let alive = true;
    payPixCode(line.id)
      .catch(() => null)
      .then((res) => {
        if (!alive) return;
        if (res?.ok) setPix({ state: "ok", code: res.data.code, keyMasked: res.data.keyMasked });
        else setPix(res?.code === "VALIDATION" ? { state: "none" } : { state: "error" });
      });
    return () => {
      alive = false;
    };
  }, [line.id, attempt]);

  async function copy(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      notify.success("Pix copiado");
    } catch {
      setShowCode(true);
      notify.error("CLIPBOARD");
    }
  }

  if (pix.state === "loading")
    return (
      <p role="status" className="text-center text-sm font-semibold text-muted">
        Gerando o Pix…
      </p>
    );
  if (pix.state === "error")
    return (
      <div role="alert" className="grid gap-2 text-center text-sm font-semibold text-fail">
        Não deu para gerar o Pix agora.
        <Botao
          type="button"
          className={secondary}
          onClick={() => {
            setPix({ state: "loading" });
            setAttempt((n) => n + 1);
          }}
        >
          Tentar de novo
        </Botao>
      </div>
    );
  if (pix.state === "none")
    return (
      <p className="text-sm font-semibold text-muted">
        Sem chave Pix em Como recebe (Equipe). Como ela recebe: {payoutLine(payout)}
      </p>
    );
  return (
    <div className="grid gap-2">
      <div className="flex items-center gap-3 rounded-2xl border border-dashed border-primary/40 p-3">
        <QrImage value={pix.code} alt={`QR code do Pix de ${line.name}`} className="size-24 shrink-0 rounded-xl bg-white p-1" />
        <p className="grid min-w-0 text-sm font-semibold text-muted">
          <b className="text-base text-fg">Pix de {line.name}</b>
          <span>{pix.keyMasked}</span>
          <span>Valor já preenchido</span>
        </p>
      </div>
      {showCode ? <p className="select-all break-all rounded-2xl bg-soft p-3 text-xs font-semibold">{pix.code}</p> : null}
      <Botao type="button" onClick={() => copy(pix.code)} className={primary}>
        Copiar Pix copia e cola
      </Botao>
    </div>
  );
}
