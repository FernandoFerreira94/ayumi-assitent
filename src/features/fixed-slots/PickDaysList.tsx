"use client";

import { useMemo, useState } from "react";
import { addDays, todayStr } from "@/lib/dates";
import { dayMonth, DateRow, PreviewState, primaryButton, TimeGrid, useFreeTimes } from "./FixedSlotForm";

/** Quantos dias para frente aparecem para escolher. */
const DAYS_AHEAD = 28;

type Item = { date: string; time: string };

/** "Dias avulsos": os próximos dias com horário livre; toca no dia, escolhe o horário, até as sessões que faltam. */
export function PickDaysList({
  clientId,
  serviceIds,
  count,
  pending,
  onSubmit,
}: {
  clientId: string;
  serviceIds: string[];
  /** sessões que faltam marcar (até 30) */
  count: number;
  pending: boolean;
  onSubmit: (items: Item[]) => void;
}) {
  const today = todayStr();
  const dates = useMemo(() => Array.from({ length: DAYS_AHEAD }, (_, i) => addDays(today, i)), [today]);
  const { byDate, error, retry } = useFreeTimes({ clientId, serviceIds, dates });
  const [picked, setPicked] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const chosen = Object.keys(picked).length;
  const full = chosen >= count;
  const days = byDate?.filter((d) => d.times.length) ?? null;
  const items = Object.entries(picked)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, time]) => ({ date, time }));

  function drop(date: string) {
    setPicked((p) => Object.fromEntries(Object.entries(p).filter(([d]) => d !== date)));
  }

  return (
    <div className="grid gap-3">
      <p className="text-sm font-semibold text-muted">
        {full ? `Já escolheu as ${count}.` : `Toque nos dias que quer. Faltam ${count - chosen} de ${count}.`}
      </p>
      {days === null ? (
        <PreviewState error={error} retry={retry} />
      ) : days.length ? (
        <ul className="grid gap-1.5" aria-label="Próximos dias livres">
          {days.map((d) => {
            const time = picked[d.date];
            return (
              <DateRow
                key={d.date}
                date={d.date}
                time={time ?? `${d.times.length} ${d.times.length === 1 ? "livre" : "livres"}`}
                warn={false}
                detail={time ? "Escolhido" : "Toque para ver os horários"}
                end={
                  time ? (
                    <button
                      type="button"
                      aria-label={`Tirar ${dayMonth(d.date)}`}
                      onClick={() => drop(d.date)}
                      className="min-h-11 rounded-full bg-ok-bg px-3.5 text-sm font-bold text-ok"
                    >
                      Tirar
                    </button>
                  ) : (
                    <button
                      type="button"
                      aria-label={`Escolher ${dayMonth(d.date)}`}
                      aria-expanded={open === d.date}
                      disabled={full}
                      onClick={() => setOpen(open === d.date ? null : d.date)}
                      className="min-h-11 rounded-full bg-soft px-3.5 text-sm font-bold text-primary-text disabled:opacity-50"
                    >
                      Escolher
                    </button>
                  )
                }
              >
                {open === d.date && !time ? (
                  <div className="pl-12">
                    <TimeGrid
                      label={`Horários de ${dayMonth(d.date)}`}
                      times={d.times}
                      value={null}
                      onPick={(t) => {
                        setPicked((p) => ({ ...p, [d.date]: t }));
                        setOpen(null);
                      }}
                    />
                  </div>
                ) : null}
              </DateRow>
            );
          })}
        </ul>
      ) : (
        <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-muted">
          Sem dia livre nas próximas 4 semanas.
        </p>
      )}
      <button
        type="button"
        onClick={() => onSubmit(items)}
        disabled={pending || chosen === 0}
        className={primaryButton}
      >
        {pending ? <span className="spin" aria-hidden="true" /> : null}
        {pending ? "Marcando…" : chosen ? `Marcar ${chosen}` : "Escolha os dias"}
      </button>
    </div>
  );
}
