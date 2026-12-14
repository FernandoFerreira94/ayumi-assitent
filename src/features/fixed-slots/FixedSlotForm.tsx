"use client";

import { useEffect, useState } from "react";
import { weekdayOf } from "@/features/hours/slots";
import { addDays, toInstant, todayStr } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { previewFixedAction } from "./actions";
import { firstDates, fixedLabel, PREVIEW_COUNT, type DateCheck, type FixedRule } from "./rules";

export const primaryButton =
  "btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60";
export const choiceChip =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-3.5 text-sm font-bold text-primary-text aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary";

/** Segunda primeiro, como na prancha: o número é o dia da semana (0 = domingo). */
const DAYS = [
  [1, "S", "segunda"],
  [2, "T", "terça"],
  [3, "Q", "quarta"],
  [4, "Q", "quinta"],
  [5, "S", "sexta"],
  [6, "S", "sábado"],
  [0, "D", "domingo"],
] as const;
export const WEEK_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
export const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** Primeiro dia que ainda dá: hoje, ou amanhã se o horário de hoje já passou. */
export function startFor(weekday: number, time: string, now = new Date()): string {
  const today = todayStr(now);
  return weekdayOf(today) === weekday && toInstant(today, time) <= now ? addDays(today, 1) : today;
}

export function DayTimeFields({
  weekday,
  time,
  onWeekday,
  onTime,
}: {
  weekday: number;
  time: string;
  onWeekday: (v: number) => void;
  onTime: (v: string) => void;
}) {
  return (
    <>
      <div className="grid gap-1.5">
        <p className="text-sm font-bold">Dia</p>
        <div className="grid grid-cols-7 gap-1" role="group" aria-label="Dia da semana">
          {DAYS.map(([n, letter, name]) => (
            <button
              key={n}
              type="button"
              aria-label={name}
              aria-pressed={weekday === n}
              onClick={() => onWeekday(n)}
              className={`${choiceChip} rounded-xl px-0`}
            >
              {letter}
            </button>
          ))}
        </div>
      </div>
      <label className="grid justify-items-center gap-1.5">
        <span className="justify-self-start text-sm font-bold">Horário</span>
        <input
          type="time"
          value={time}
          // O seletor do iPhone pode limpar o campo: fica o horário anterior
          onChange={(e) => e.target.value && onTime(e.target.value.slice(0, 5))}
          className="min-h-13 w-40 rounded-2xl border border-line bg-surface text-center text-2xl font-bold text-primary-text"
        />
      </label>
    </>
  );
}

export type PreviewRow = { date: string; time: string; check: DateCheck; suggestions: string[] };

/** Situação de cada data no servidor. `rows` fica null enquanto a resposta não é a do pedido atual. */
export function usePreview(input: {
  clientId: string;
  serviceIds: string[];
  dates: { date: string; time: string }[];
  /** Mudando o horário fixo: os horários da própria série não contam como ocupados */
  slotId?: string;
}) {
  const key = JSON.stringify(input);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{ key: string; rows: PreviewRow[] | null; error: ErrorCode | null }>();
  useEffect(() => {
    let alive = true;
    // Girar a roda do horário muda o valor várias vezes: pergunta só quando para
    const t = setTimeout(() => {
      previewFixedAction(JSON.parse(key))
        .catch(() => null)
        .then((r) => {
          if (!alive) return;
          setState(r?.ok ? { key, rows: r.data, error: null } : { key, rows: null, error: r ? r.code : "NETWORK" });
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [key, attempt]);
  const fresh = state?.key === key ? state : null;
  return { rows: fresh?.rows ?? null, error: fresh?.error ?? null, retry: () => setAttempt((n) => n + 1) };
}

export function PreviewState({ error, retry }: { error: ErrorCode | null; retry: () => void }) {
  return error ? (
    <div
      role="alert"
      className="flex items-center gap-3 rounded-2xl bg-fail-bg px-4 py-3 text-sm font-semibold text-fail"
    >
      <span className="flex-1">{messageFor(error)}</span>
      <button type="button" onClick={retry} className="min-h-11 px-2 font-bold underline">
        Tentar de novo
      </button>
    </div>
  ) : (
    <div className="grid gap-1.5" aria-busy="true" aria-label="Conferindo as datas">
      <div className="skel h-13 rounded-2xl" />
      <div className="skel h-13 rounded-2xl" />
      <div className="skel h-13 rounded-2xl" />
    </div>
  );
}

/** Uma data da lista: dia em destaque, texto e a situação (selo ou botão) à direita. */
export function DateRow({
  date,
  time,
  detail,
  warn,
  end,
  children,
}: {
  date: string;
  time: string;
  detail: string;
  warn: boolean;
  end: React.ReactNode;
  /** embaixo da linha: as sugestões de troca */
  children?: React.ReactNode;
}) {
  return (
    <li className="grid gap-1.5">
      <div
        className={`flex items-center gap-3 rounded-2xl bg-surface px-3 py-2 ${warn ? "outline-[1.5px] outline-solid outline-wait/50" : ""}`}
      >
        <span className="w-9 text-center leading-tight">
          <span className="block text-[11px] font-bold uppercase text-muted">{WEEK_SHORT[weekdayOf(date)]}</span>
          <b className="text-lg tabular-nums">{date.slice(8)}</b>
        </span>
        <span className="min-w-0 flex-1 text-sm font-bold">
          {dayMonth(date)} · {time}
          <span className="block text-xs font-semibold text-muted">{detail}</span>
        </span>
        {end}
      </div>
      {children}
    </li>
  );
}

export const statusPill = (ok: boolean) =>
  `rounded-full px-2.5 py-1 text-xs font-bold ${ok ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`;

const STATUS: Record<DateCheck, string> = {
  free: "Livre",
  holiday: "Confira",
  busy: "Ocupado",
  blocked: "Bloqueado",
  closed: "Fechado",
};
/** Feriado o robô marca mesmo; o resto ele não marca e avisa. */
export const canBook = (check: DateCheck) => check === "free" || check === "holiday";

const RHYTHMS = [
  [1, "Toda semana"],
  [2, "A cada 2"],
  [4, "A cada 4"],
] as const;

/** Dia, horário e frequência do horário fixo, com as próximas datas. Serve para criar e para mudar. */
export function FixedSlotForm({
  clientId,
  serviceIds,
  used,
  total,
  initial,
  slotId,
  pending,
  onSubmit,
}: {
  clientId: string;
  serviceIds: string[];
  /** sessões do pacote já usadas e o total dele, para "Sessão 2 de 4" */
  used: number;
  total: number;
  /** regra atual, ao mudar o horário fixo */
  initial?: FixedRule;
  slotId?: string;
  pending: boolean;
  onSubmit: (rule: FixedRule) => void;
}) {
  const [weekday, setWeekday] = useState(() => initial?.weekday ?? weekdayOf(todayStr()));
  const [time, setTime] = useState(initial?.time ?? "18:00");
  const [everyWeeks, setEveryWeeks] = useState<FixedRule["everyWeeks"]>(initial?.everyWeeks ?? 1);
  const from = startFor(weekday, time);
  // Mesmo dia e ritmo: mantém o começo antigo, para "a cada 2/4 semanas" não trocar de semana
  const same = initial && initial.weekday === weekday && initial.everyWeeks === everyWeeks;
  const rule: FixedRule = { weekday, time, everyWeeks, startsOn: same ? initial.startsOn : from };
  const dates = firstDates(rule, rule.startsOn > from ? rule.startsOn : from, PREVIEW_COUNT).map((date) => ({
    date,
    time,
  }));
  const { rows, error, retry } = usePreview({ clientId, serviceIds, dates, slotId });
  const left = total - used;

  return (
    <div className="grid gap-3">
      <DayTimeFields weekday={weekday} time={time} onWeekday={setWeekday} onTime={setTime} />
      <div className="grid gap-1.5">
        <p className="text-sm font-bold">Repete</p>
        <div className="grid grid-cols-3 gap-1 rounded-2xl bg-soft p-1" role="group" aria-label="Repete">
          {RHYTHMS.map(([n, label]) => (
            <button
              key={n}
              type="button"
              aria-pressed={everyWeeks === n}
              onClick={() => setEveryWeeks(n)}
              className="min-h-11 rounded-xl px-1 text-sm font-bold text-primary-text aria-pressed:bg-surface aria-pressed:text-fg aria-pressed:shadow-sm"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-1.5">
        <p className="text-sm font-bold">Próximas</p>
        {rows ? (
          <ul className="grid gap-1.5" aria-label="Próximas">
            {rows.map((r, i) => (
              <DateRow
                key={r.date}
                date={r.date}
                time={r.time}
                warn={r.check !== "free"}
                detail={
                  r.check === "holiday"
                    ? "Feriado"
                    : !canBook(r.check)
                      ? "Esse dia não vai ser marcado"
                      : // Mudando o horário fixo, a contagem das sessões já andou: não arrisca o número
                        slotId
                        ? "Livre para marcar"
                        : used + i < total
                          ? `Sessão ${used + i + 1} de ${total}`
                          : "A pagar"
                }
                end={<span className={statusPill(r.check === "free")}>{STATUS[r.check]}</span>}
              />
            ))}
          </ul>
        ) : (
          <PreviewState error={error} retry={retry} />
        )}
      </div>
      <div className="grid gap-2">
        {!slotId && left > 0 ? (
          <p className="text-center text-sm font-semibold text-muted">
            Depois da {total}ª, o horário <b className="text-fg">continua</b> e eu aviso para renovar.
          </p>
        ) : null}
        {slotId ? <p className="text-center text-sm font-semibold text-muted">Vale para os próximos.</p> : null}
        <button type="button" onClick={() => onSubmit(rule)} disabled={pending} className={primaryButton}>
          {pending ? <span className="spin" aria-hidden="true" /> : null}
          {pending ? "Marcando…" : `Fixar ${fixedLabel(rule)}`}
        </button>
      </div>
    </div>
  );
}
