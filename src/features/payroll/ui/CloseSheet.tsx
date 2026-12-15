"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Dot } from "@/features/team/Dot";
import { closePeriod, removeAdjustment } from "../actions";
import type { DraftLine } from "../compute";
import { money, signedMoney } from "../format";
import type { Period } from "../period";
import { AdjustmentSheet } from "./AdjustmentSheet";
import { PayrollSheet } from "./PayrollSheet";

type Open = { period: Period; label: string; lines: DraftLine[]; totalPayCents: number };

/** Texto de apoio de cada linha: o que entrou no cálculo (prancha 1b). */
function support(l: DraftLine): string {
  if (l.bond === "rent")
    return l.rentCents > 0 ? `Aluguel do período ${money(l.rentCents)}` : "Aluguel cobrado no fim do mês";
  return `${l.appointments} atend. · recebido ${money(l.receivedCents)}`;
}

/**
 * Folha "Fechar 1 a 15 dez" (prancha 1b e 4a): confere cada profissional, lança ajustes e fecha. `closePeriod`
 * sempre leva o início do período mostrado: se outra aba já fechou, o servidor responde ALREADY_CLOSED.
 */
export function CloseSheet({ open, onOpenChange, data }: { open: boolean; onOpenChange: (o: boolean) => void; data: Open }) {
  const router = useRouter();
  const [adjusting, setAdjusting] = useState<DraftLine | null>(null);
  const [busy, setBusy] = useState(false);
  const receive = data.lines.filter((l) => l.direction === "receive").reduce((s, l) => s + l.totalCents, 0);

  async function close() {
    if (busy) return;
    setBusy(true);
    const res = await closePeriod({ periodStart: data.period.start }).catch(() => null);
    setBusy(false);
    if (!res) return notify.error("NETWORK");
    if (res.ok) {
      notify.success("Período fechado");
      onOpenChange(false);
    } else {
      notify.error(res.code);
      if (res.code === "ALREADY_CLOSED") onOpenChange(false);
    }
    // Fechou ou alguém já tinha fechado: a tela passa a mostrar o fechamento
    if (res.ok || res.code === "ALREADY_CLOSED") router.refresh();
  }

  async function remove(id: string) {
    const res = await removeAdjustment(id).catch(() => null);
    if (!res) return notify.error("NETWORK");
    if (!res.ok) return notify.error(res.code);
    router.refresh();
  }

  return (
    <PayrollSheet
      open={open}
      onOpenChange={(o) => {
        if (!o) setAdjusting(null);
        onOpenChange(o);
      }}
      title={`Fechar ${data.label}`}
      description="Confira antes de fechar. Depois de fechado, os valores não mudam."
    >
      {adjusting ? (
        <AdjustmentSheet
          professionalId={adjusting.professionalId}
          name={adjusting.name}
          onDone={() => setAdjusting(null)}
        />
      ) : (
        <>
          {data.lines.length === 0 ? (
            <p className="py-6 text-center font-semibold text-muted">Nada a pagar neste período.</p>
          ) : (
            <ul aria-label="Profissionais do fechamento" className="divide-y divide-line">
              {data.lines.map((l) => (
                <li key={l.professionalId} className="flex items-start gap-3 py-3">
                  <Dot name={l.name} color={null} />
                  <div className="grid min-w-0 flex-1 gap-0.5">
                    <b className="truncate">{l.name}</b>
                    <span className="text-sm font-semibold text-muted">{support(l)}</span>
                    {l.adjustments.map((a, i) => (
                      <span key={a.id ?? `c${i}`} className="flex items-center gap-2 text-sm font-bold text-primary-text">
                        <span className="min-w-0 truncate">
                          {signedMoney(a.amountCents)} · {a.reason}
                        </span>
                        {a.id ? (
                          <button
                            type="button"
                            onClick={() => remove(a.id!)}
                            aria-label={`Remover ajuste ${a.reason}`}
                            className="min-h-11 shrink-0 px-2 text-muted underline"
                          >
                            remover
                          </button>
                        ) : null}
                      </span>
                    ))}
                    {l.salaryCents ? (
                      <span className="text-sm font-semibold text-muted">
                        Salário {money(l.salaryCents)} (fora do sistema)
                      </span>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setAdjusting(l)}
                      className="min-h-11 w-fit text-left text-sm font-bold text-primary-text"
                    >
                      + Ajuste
                    </button>
                  </div>
                  <span className="grid shrink-0 text-right">
                    <b className={`tabular-nums ${l.direction === "receive" ? "text-ok" : l.totalCents === 0 ? "text-muted" : ""}`}>
                      {money(l.totalCents)}
                    </b>
                    {l.direction === "receive" && l.totalCents > 0 ? (
                      <span className="text-xs font-semibold text-ok">a receber</span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex items-baseline justify-between border-t border-line pt-3">
            <span className="font-bold">Total a pagar</span>
            <b className="text-2xl tabular-nums text-primary-text">{money(data.totalPayCents)}</b>
          </div>
          {receive > 0 ? (
            <p className="mt-1 flex justify-between text-sm font-semibold text-muted">
              <span>A receber (aluguel)</span>
              <span className="tabular-nums">{money(receive)}</span>
            </p>
          ) : null}
          <div className="mt-4 flex gap-2">
            <button type="button" onClick={() => onOpenChange(false)} className="btn-glass min-h-12 flex-1 rounded-full font-bold">
              Agora não
            </button>
            <button
              type="button"
              onClick={close}
              disabled={busy}
              className="btn-tint min-h-12 flex-[1.4] rounded-full font-bold disabled:opacity-60"
            >
              Fechar período
            </button>
          </div>
        </>
      )}
    </PayrollSheet>
  );
}
