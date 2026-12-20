"use client";

import { useState } from "react";
import { weekdayOf } from "@/features/hours/slots";
import { todayStr } from "@/lib/dates";
import {
  canBook,
  choiceChip,
  dayMonth,
  DateRow,
  DayTimeFields,
  gridDates,
  PreviewState,
  primaryButton,
  startFor,
  statusPill,
  useFreeTimes,
  usePreview,
  WEEK_SHORT,
} from "./FixedSlotForm";
import { firstDates, fixedLabel, type DateCheck } from "./rules";

type Item = { date: string; time: string };

const WHY: Record<Exclude<DateCheck, "free" | "holiday">, string> = {
  busy: "Ocupado",
  blocked: "Bloqueado na agenda",
  closed: "Fora do expediente",
};

/** Sugestão do servidor: "17:00" (mesmo dia) ou "AAAA-MM-DD HH:MM" (outro dia). */
const toItem = (suggestion: string, date: string): Item => {
  const [a, b] = suggestion.split(" ");
  return b ? { date: a!, time: b } : { date, time: a! };
};

/** "Agendar todas agora": uma data por semana, com troca ali mesmo nas que não dão. */
export function BookAllList({
  clientId,
  serviceIds,
  count,
  used,
  expiresOn,
  pending,
  onSubmit,
}: {
  clientId: string;
  serviceIds: string[];
  /** sessões que restam para marcar (até 30) */
  count: number;
  used: number;
  /** como a venda mostra ("13/03") */
  expiresOn?: string;
  pending: boolean;
  onSubmit: (items: Item[]) => void;
}) {
  const [weekday, setWeekday] = useState(() => weekdayOf(todayStr()));
  const [time, setTime] = useState("18:00");
  const [changed, setChanged] = useState<Record<number, Item>>({});
  const [asking, setAsking] = useState<number | null>(null);
  const reset = () => {
    setChanged({});
    setAsking(null);
  };
  const rule = { weekday, time, everyWeeks: 1 as const, startsOn: startFor(weekday, time) };
  const items = firstDates(rule, rule.startsOn, count).map((date, i) => changed[i] ?? { date, time });
  const { rows, error, retry } = usePreview({ clientId, serviceIds, dates: items });
  const grid = useFreeTimes({ clientId, serviceIds, dates: gridDates(weekday) });
  const ready = !!rows && rows.every((r) => canBook(r.check)) && !!grid.times?.includes(time);

  return (
    <div className="grid gap-3">
      <DayTimeFields
        weekday={weekday}
        time={time}
        times={grid.times}
        error={grid.error}
        retry={grid.retry}
        onWeekday={(v) => {
          setWeekday(v);
          reset();
        }}
        onTime={(v) => {
          setTime(v);
          reset();
        }}
      />
      <p className="text-sm font-semibold text-muted">
        <span className="inline-block first-letter:uppercase">{fixedLabel(rule)}</span> · troque o dia que não servir
      </p>
      {rows ? (
        <ul className="grid gap-1.5" aria-label="Sessões">
          {rows.map((r, i) => {
            const session = `Sessão ${used + i + 1}${expiresOn && i === rows.length - 1 ? ` · vale até ${expiresOn}` : ""}`;
            return (
              <DateRow
                key={i}
                date={r.date}
                time={r.time}
                warn={r.check !== "free"}
                detail={
                  r.check === "holiday"
                    ? `${session} · Feriado`
                    : canBook(r.check)
                      ? session
                      : WHY[r.check as keyof typeof WHY]
                }
                end={
                  canBook(r.check) ? (
                    <span className={statusPill(r.check === "free")}>{r.check === "free" ? "Livre" : "Confira"}</span>
                  ) : (
                    <button
                      type="button"
                      aria-expanded={asking === i}
                      onClick={() => setAsking(asking === i ? null : i)}
                      className="min-h-11 rounded-full bg-wait-bg px-3.5 text-sm font-bold text-wait"
                    >
                      Trocar
                    </button>
                  )
                }
              >
                {asking === i && !canBook(r.check) ? (
                  <div className="flex flex-wrap gap-1.5 pl-12" role="group" aria-label="Outros horários">
                    {r.suggestions.map((s) => {
                      const next = toItem(s, r.date);
                      return (
                        <button
                          key={s}
                          type="button"
                          onClick={() => {
                            setChanged((c) => ({ ...c, [i]: next }));
                            setAsking(null);
                          }}
                          className={choiceChip}
                        >
                          {next.date === r.date
                            ? next.time
                            : `${WEEK_SHORT[weekdayOf(next.date)]} ${dayMonth(next.date)}`}
                        </button>
                      );
                    })}
                    {r.suggestions.length === 0 ? (
                      <p className="text-sm font-semibold text-muted">
                        Sem horário livre perto. Mude o dia ou o horário.
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </DateRow>
            );
          })}
        </ul>
      ) : (
        <PreviewState error={error} retry={retry} />
      )}
      <button type="button" onClick={() => onSubmit(items)} disabled={pending || !ready} className={primaryButton}>
        {pending ? <span className="spin" aria-hidden="true" /> : null}
        {pending ? "Marcando…" : `Marcar as ${count}`}
      </button>
    </div>
  );
}
