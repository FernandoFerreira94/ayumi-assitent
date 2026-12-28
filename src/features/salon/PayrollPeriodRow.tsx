"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Icon } from "@/components/ui/Icon";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import type { PayrollPeriodKind } from "@/features/payroll/period";
import { setPayrollPeriod } from "./actions";

const OPTIONS: { kind: PayrollPeriodKind; title: string; sub: string }[] = [
  { kind: "weekly", title: "Toda semana", sub: "De segunda a domingo" },
  { kind: "biweekly", title: "A cada 2 semanas", sub: "14 dias seguidos, a partir de uma segunda" },
  { kind: "semimonthly", title: "Quinzenal", sub: "Do dia 1 ao 15 e do 16 ao fim do mês" },
  { kind: "monthly", title: "Mensal", sub: "Do dia 1 ao último dia do mês" },
];
const LABEL: Record<PayrollPeriodKind, string> = {
  weekly: "Toda semana",
  biweekly: "A cada 2 semanas",
  semimonthly: "Quinzenal",
  monthly: "Mensal",
};

/**
 * Regras da equipe > "Fechamento da equipe": de quanto em quanto tempo a dona fecha e paga a equipe. A linha só aparece com a
 * comissão ligada (quem a esconde é o `TeamRules`). A escolha vale para o próximo período a fechar; os já
 * fechados ficam como estão. A quinzena (2 semanas) parte da segunda da semana atual quando não há outra.
 */
export function PayrollPeriodRow({ kind }: { kind: PayrollPeriodKind }) {
  const router = useRouter();
  const side = useSheetSide();
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(kind);
  const [pick, setPick] = useState(kind);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (pick === current) return setOpen(false);
    setBusy(true);
    const res = await setPayrollPeriod(pick).catch(() => null);
    setBusy(false);
    if (!res?.ok) return notify.error(res && !res.ok ? res.code : "NETWORK", () => void save());
    setCurrent(pick);
    setOpen(false);
    notify.success("Fechamento da equipe", LABEL[pick]);
    router.refresh();
  }

  return (
    <>
      <li className="border-t border-line">
        <button
          type="button"
          onClick={() => {
            setPick(current);
            setOpen(true);
          }}
          className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left"
        >
          <span className="min-w-0 flex-1">
            <b className="block">Fechamento da equipe</b>
            <span className="block text-sm font-semibold text-muted">{LABEL[current]}</span>
          </span>
          <Icon name="arrowRight" size={18} className="text-muted" />
        </button>
      </li>
      <Drawer.NestedRoot direction={side} open={open} repositionInputs={false} dismissible={!busy} onOpenChange={setOpen}>
        <Drawer.Portal>
          <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
          <Drawer.Content
            className={sheetClass(
              side,
              "fixed inset-x-0 bottom-0 mx-auto max-w-[520px] rounded-t-3xl pt-4 outline-none",
              "sheet z-50 flex flex-col",
            )}
          >
            <SidePanelClose />
            <div className="px-5 md:px-0">
              <Drawer.Title className="pr-12 text-xl font-bold">Fechamento da equipe</Drawer.Title>
              <Drawer.Description className="pb-3 text-sm font-semibold text-muted">
                De quanto em quanto tempo você fecha e paga a equipe. Vale para o próximo período; os já fechados não mudam.
              </Drawer.Description>
            </div>
            <div className={SHEET_SCROLL}>
              <div role="radiogroup" aria-label="Período do fechamento" className="grid gap-2 pb-4">
                {OPTIONS.map((o) => (
                  <label
                    key={o.kind}
                    className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] px-4 py-3 transition-colors ${
                      pick === o.kind ? "border-primary bg-soft/60" : "border-line bg-surface"
                    }`}
                  >
                    <input
                      type="radio"
                      name="payroll-period"
                      checked={pick === o.kind}
                      onChange={() => setPick(o.kind)}
                      className="mt-0.5 size-5 shrink-0 accent-[var(--primary)]"
                    />
                    <span className="min-w-0">
                      <b className="block">{o.title}</b>
                      <span className="block text-sm font-semibold text-muted">{o.sub}</span>
                    </span>
                  </label>
                ))}
              </div>
              <Botao
                type="button"
                disabled={busy}
                onClick={() => void save()}
                className="btn-tint mb-2 flex min-h-12 w-full items-center justify-center gap-2 rounded-full font-bold disabled:opacity-60"
              >
                {busy ? "Salvando…" : "Salvar"}
              </Botao>
            </div>
          </Drawer.Content>
        </Drawer.Portal>
      </Drawer.NestedRoot>
    </>
  );
}
