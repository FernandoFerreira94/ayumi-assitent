"use client";

import { useEffect, useMemo, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Botao } from "@/components/ui/Botao";
import { weekdayOf } from "@/features/hours/slots";
import { addDays, toInstant, todayStr } from "@/lib/dates";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { freeTimesAction, previewFixedAction } from "./actions";
import { firstDates, fixedLabel, PREVIEW_COUNT, type DateCheck, type FixedRule } from "./rules";

export const primaryButton =
  "btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-full px-5 font-bold disabled:opacity-60";
export const choiceChip =
  "escolha inline-flex min-h-11 items-center justify-center rounded-full border border-line bg-surface px-3.5 text-sm font-bold text-primary-text aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary";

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

/** As 2 próximas datas de um dia da semana (hoje conta): a grade mostra o que está livre em pelo menos uma. */
export const gridDates = (weekday: number, today = todayStr()) =>
  firstDates({ weekday, time: "00:00", everyWeeks: 1, startsOn: today }, today, 2);

export function DayTimeFields({
  weekday,
  time,
  times,
  error,
  retry,
  onWeekday,
  onTime,
}: {
  weekday: number;
  time: string;
  /** horários livres para tocar; null enquanto carrega */
  times: string[] | null;
  error: ErrorCode | null;
  retry: () => void;
  onWeekday: (v: number) => void;
  onTime: (v: string) => void;
}) {
  // O horário escolhido sumiu da grade (trocou o dia): fica o primeiro livre, nunca um horário que não está lá
  useEffect(() => {
    if (times?.length && !times.includes(time)) onTime(times[0]!);
  }, [times, time, onTime]);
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
      <div className="grid gap-1.5">
        <p className="text-sm font-bold">Horário</p>
        {times === null ? (
          <PreviewState error={error} retry={retry} />
        ) : times.length ? (
          <TimeGrid label="Horário" times={times} value={time} onPick={onTime} />
        ) : (
          <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold text-muted">Sem horário livre nesse dia.</p>
        )}
      </div>
    </>
  );
}

/** Grade de horários livres para tocar (o mesmo jeito em todo lugar que escolhe horário). */
export function TimeGrid({
  label,
  times,
  value,
  disabled,
  onPick,
}: {
  label: string;
  times: string[];
  value: string | null;
  disabled?: boolean;
  onPick: (time: string) => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-1.5" role="group" aria-label={label}>
      {times.map((t) => (
        <button
          key={t}
          type="button"
          aria-pressed={value === t}
          disabled={disabled}
          onClick={() => onPick(t)}
          className={`${choiceChip} px-0 tabular-nums`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/**
 * Horários livres de cada data no servidor. `byDate`/`times` ficam null enquanto a resposta não é a do pedido atual.
 * `times` = todos os horários que aparecem em alguma data, em ordem; `keep` entra sempre (horário atual da série).
 */
export function useFreeTimes(input: {
  clientId: string;
  serviceIds: string[];
  dates: string[];
  slotId?: string;
  keep?: string;
}) {
  const { keep, ...ask } = input;
  const key = JSON.stringify(ask);
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<{
    key: string;
    byDate: { date: string; times: string[] }[] | null;
    error: ErrorCode | null;
  }>();
  useEffect(() => {
    let alive = true;
    const t = setTimeout(() => {
      freeTimesAction(JSON.parse(key))
        .catch(() => null)
        .then((r) => {
          if (!alive) return;
          setState(r?.ok ? { key, byDate: r.data, error: null } : { key, byDate: null, error: r ? r.code : "NETWORK" });
        });
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [key, attempt]);
  const fresh = state?.key === key ? state : null;
  const byDate = fresh?.byDate ?? null;
  const times = useMemo(() => {
    if (!byDate) return null;
    const all = new Set(byDate.flatMap((d) => d.times));
    if (keep) all.add(keep);
    return [...all].sort();
  }, [byDate, keep]);
  return { byDate, times, error: fresh?.error ?? null, retry: () => setAttempt((n) => n + 1) };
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
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-x-3 text-sm font-bold">
            <span className="inline-flex items-center gap-1">
              <Icon name="calendar" size={14} className="text-primary-text" />
              {dayMonth(date)}
            </span>
            <span className="inline-flex items-center gap-1 tabular-nums">
              <Icon name="clock" size={14} className="text-primary-text" />
              {time}
            </span>
          </span>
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
  // Mudando o horário fixo no mesmo dia, o horário de hoje continua na grade mesmo que o resto do dia encha
  const keep = initial && initial.weekday === weekday ? initial.time : undefined;
  const grid = useFreeTimes({ clientId, serviceIds, dates: gridDates(weekday), slotId, keep });
  const ready = !!grid.times?.includes(time);
  const left = total - used;

  return (
    <div className="grid gap-3">
      <DayTimeFields
        weekday={weekday}
        time={time}
        times={grid.times}
        error={grid.error}
        retry={grid.retry}
        onWeekday={setWeekday}
        onTime={setTime}
      />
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
        <Botao type="button" onClick={() => onSubmit(rule)} disabled={pending || !ready} className={primaryButton}>
          {pending ? <span className="spin" aria-hidden="true" /> : null}
          {pending ? "Marcando…" : `Fixar ${fixedLabel(rule)}`}
        </Botao>
      </div>
    </div>
  );
}
