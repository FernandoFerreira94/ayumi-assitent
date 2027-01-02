"use client";

import { useState } from "react";
import { daysBetween } from "@/features/blocks/days";
import { monthGrid } from "@/components/ui/Calendario";
import { Icon } from "@/components/ui/Icon";
import { useTranslations } from "next-intl";
import { useFormat } from "@/i18n/useFormat";

const DIAS = [0, 1, 2, 3, 4, 5, 6] as const;

/** Mês YYYY-MM deslocado `n` meses. */
const shift = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};

export type PickedRange = { from: string; to: string | null };

/** 1º toque é o começo e o 2º o fim; tocar antes do começo, ou com o período pronto, recomeça. */
export function nextRange(cur: PickedRange | null, day: string): PickedRange {
  if (!cur || cur.to || day < cur.from) return { from: day, to: null };
  return { from: cur.from, to: day };
}

/** Calendário de primeiro e último dia, com o visual do DateField, sempre aberto. */
export function DayRangePicker({
  value,
  onChange,
  min,
  maxDays,
  today,
}: {
  value: PickedRange | null;
  onChange: (v: PickedRange) => void;
  /** Primeiro dia que pode ser escolhido (YYYY-MM-DD) */
  min: string;
  maxDays: number;
  /** Ganha o contorno de hoje, como no DateField */
  today?: string;
}) {
  const datas = useFormat();
  const t = useTranslations("ui");
  const [month, setMonth] = useState((value?.from ?? min).slice(0, 7));
  const arrow = "grid size-11 place-items-center rounded-full bg-white/70 text-fg";

  return (
    <div role="group" aria-label={t("periodo")} className="rounded-3xl bg-bg p-3">
      <div className="mb-2 flex items-center justify-between">
        <button type="button" aria-label={t("mesAnterior")} onClick={() => setMonth((m) => shift(m, -1))} className={arrow}>
          <Icon name="arrowLeft" size={18} />
        </button>
        <p aria-live="polite" className="text-base font-bold">
          {datas.monthYear(`${month}-01`)}
        </p>
        <button type="button" aria-label={t("proximoMes")} onClick={() => setMonth((m) => shift(m, 1))} className={arrow}>
          <Icon name="arrowRight" size={18} />
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center">
        {DIAS.map((i) => (
          <span key={i} aria-hidden="true" className="py-1 text-xs font-bold text-muted">
            {t(`diaLetra${i}`)}
          </span>
        ))}
        {monthGrid(month).map(({ date, inMonth }, i) => {
          const end = date === value?.from || date === value?.to;
          const middle = !!value?.to && date > value.from && date < value.to;
          // O limite só vale enquanto falta o último dia: com o período pronto, o próximo toque recomeça
          const tooFar = !!value && !value.to && daysBetween(value.from, date) > maxDays;
          const disabled = date < min || tooFar;
          const isToday = date === today;
          return (
            <button
              key={date}
              type="button"
              disabled={disabled}
              onClick={() => onChange(nextRange(value, date))}
              aria-pressed={end}
              aria-label={`${Number(date.slice(8))}, ${t(`diaLongo${i % 7}`)}${isToday ? t("diaHoje") : ""}${middle ? t("diaNoPeriodo") : ""}`}
              className={`mx-auto grid size-11 place-items-center rounded-full text-base font-bold tabular-nums ${
                end
                  ? "bg-primary text-on-primary"
                  : middle
                    ? "bg-soft text-primary-text"
                    : disabled
                      ? "text-muted/40"
                      : isToday
                        ? "text-primary-text shadow-[inset_0_0_0_1.5px_var(--primary)]"
                      : inMonth
                        ? "text-fg active:bg-soft md:hover:bg-soft"
                        : "text-muted/50"
              }`}
            >
              {Number(date.slice(8))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
