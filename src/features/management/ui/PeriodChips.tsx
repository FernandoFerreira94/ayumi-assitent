"use client";

import Link from "next/link";
import { useGlass } from "@/features/glass/useGlass";
import { DateRangeField } from "@/components/ui/DateRangeField";
import { Botao } from "@/components/ui/Botao";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Drawer } from "@/components/ui/Gaveta";
import { SHEET_SCROLL, SidePanelClose, sheetClass, useSheetSide } from "@/components/ui/AdaptiveSheet";
import { addDays, isDateStr } from "@/lib/dates";
import { customParam, type PeriodKey } from "../period";
import { Aba, AbaRotulo, Abas, useAbaClass } from "@/components/ui/Abas";

const chip =
  "flex min-h-11 shrink-0 items-center justify-center whitespace-nowrap rounded-full px-4 text-sm font-bold aria-[current=page]:bg-surface aria-pressed:bg-surface aria-[current=page]:shadow-sm aria-pressed:shadow-sm";
const glassChip = "flex-1 whitespace-nowrap px-2 text-sm";
const field =
  "min-h-12 w-full rounded-2xl border-[1.5px] border-line bg-surface px-4 text-base font-semibold text-fg outline-none focus:border-primary aria-invalid:border-fail";

/**
 * Este mês · Mês passado · Escolher… (prancha telas 2 e 4). Os dois primeiros são links (`?p=`); "Escolher…" abre
 * uma folha com duas datas. Com datas escolhidas, o chip mostra o intervalo. Serve à Gestão e a Meus números.
 */
export function PeriodChips({
  basePath = "/gestao",
  current,
  label,
  from,
  to,
  labels,
}: {
  /** Página que recebe o `?p=` */
  basePath?: string;
  current: PeriodKey;
  /** Rótulo do período carregado ("dezembro", "03/11 a 20/11") */
  label: string;
  /** Início e fim (exclusivo) do período carregado, YYYY-MM-DD: preenchem as datas da folha */
  from: string;
  to: string;
  /** Fechamento da equipe: rótulos dos dois primeiros chips (o período em aberto e o último fechado) */
  labels?: { current: string; previous: string };
}) {
  const [open, setOpen] = useState(false);
  const link = useAbaClass(chip, glassChip);
  return (
    <>
      <Abas papel="navigation" label="Período" value={current} antes="flex gap-1 overflow-x-auto rounded-full bg-soft p-1">
        <Link
          href={`${basePath}?p=atual`}
          scroll={false}
          aria-current={current === "atual" ? "page" : undefined}
          className={link}
        >
          <AbaRotulo on={current === "atual"}>{labels?.current ?? "Este mês"}</AbaRotulo>
        </Link>
        <Link
          href={`${basePath}?p=anterior`}
          scroll={false}
          aria-current={current === "anterior" ? "page" : undefined}
          className={link}
        >
          <AbaRotulo on={current === "anterior"}>{labels?.previous ?? "Mês passado"}</AbaRotulo>
        </Link>
        <Aba
          on={current === "custom"}
          aria-pressed={current === "custom"}
          onClick={() => setOpen(true)}
          antes={chip}
          className={glassChip}
        >
          {current === "custom" ? label : "Escolher…"}
        </Aba>
      </Abas>
      {/* key: outro período carregado reabre a folha com as datas dele */}
      <PeriodSheet
        key={`${from}_${to}`}
        basePath={basePath}
        open={open}
        onOpenChange={setOpen}
        from={from}
        to={addDays(to, -1)}
      />
    </>
  );
}

function PeriodSheet({
  basePath,
  open,
  onOpenChange,
  from: initialFrom,
  to: initialTo,
}: {
  basePath: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  from: string;
  to: string;
}) {
  const side = useSheetSide();
  const router = useRouter();
  const glass = useGlass();
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const invalid = !isDateStr(from) || !isDateStr(to) || from > to;

  return (
    <Drawer.Root direction={side} repositionInputs={false} open={open} onOpenChange={onOpenChange}>
      <Drawer.Portal>
        <Drawer.Overlay className="fixed inset-0 z-40 bg-black/25" />
        <Drawer.Content
          className={sheetClass(
            side,
            "fixed inset-x-0 bottom-0 mx-auto flex max-h-[min(86dvh,calc(100dvh-env(safe-area-inset-top)-28px))] max-w-[520px] flex-col rounded-t-3xl pt-4 outline-none",
            "sheet z-50",
          )}
        >
          <SidePanelClose />
          <Drawer.Handle className="mb-3 md:hidden" />
          <form
            className={`${SHEET_SCROLL} grid content-start gap-3`}
            onSubmit={(e) => {
              e.preventDefault();
              if (invalid) return;
              onOpenChange(false);
              router.push(`${basePath}?p=${customParam(from, to)}`, { scroll: false });
            }}
          >
            <Drawer.Title className="text-xl font-bold">Escolher período</Drawer.Title>
            <Drawer.Description className="text-sm font-semibold text-muted">
              Os números entre as duas datas, as duas inclusive.
            </Drawer.Description>
            {glass ? (
              <DateRangeField startLabel="De" endLabel="Até" startsOn={from} endsOn={to} onStartsOn={setFrom} onEndsOn={setTo} required />
            ) : (
            <div className="grid grid-cols-2 gap-3">
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                De
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className={field} />
              </label>
              <label className="grid gap-1.5 text-xs font-bold uppercase tracking-wide text-muted">
                Até
                <input
                  type="date"
                  value={to}
                  min={from || undefined}
                  onChange={(e) => setTo(e.target.value)}
                  aria-invalid={from > to ? true : undefined}
                  className={field}
                />
              </label>
            </div>
            )}
            {from > to ? (
              <p role="alert" className="text-sm font-semibold text-fail">
                A data final vem depois da inicial.
              </p>
            ) : null}
            <Botao
              type="submit"
              disabled={invalid}
              className="btn-tint flex min-h-12 w-full items-center justify-center rounded-full font-bold disabled:opacity-60"
            >
              Ver período
            </Botao>
          </form>
        </Drawer.Content>
      </Drawer.Portal>
    </Drawer.Root>
  );
}
