"use client";

import { useState } from "react";
import { addDays, todayStr } from "@/lib/dates";
import { LINK_HOURS, linkDayLabel, linkOptions } from "@/features/payments/link-schedule";

const TZ = "America/Sao_Paulo";
/** Até quantos dias à frente a dona pode agendar o link. */
const AHEAD_DAYS = 15;

const chip =
  "escolha inline-flex min-h-11 shrink-0 items-center justify-center rounded-full border border-line bg-surface px-4 text-sm font-bold tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-ring aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-on-primary disabled:opacity-50";

export type LinkWhen = { date: string; time: string };

/** "ter, 09/12" e "09:00" de um instante, no fuso do estúdio. */
export function linkMoment(at: Date): { day: string; time: string } {
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(at);
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? "";
  return { day: `${p("weekday").replace(".", "")}, ${p("day")}/${p("month")}`, time: `${p("hour")}:${p("minute")}` };
}

/** "Ter, 09/12 · 09:00": resumo do horário escolhido (dia AAAA-MM-DD e hora HH:mm). */
export function whenSummary({ date, time }: LinkWhen): string {
  const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, weekday: "short" })
    .format(new Date(`${date}T12:00:00Z`))
    .replace(".", "");
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${date.slice(8)}/${date.slice(5, 7)} · ${time}`;
}

/** Dia e hora do link: os mesmos botões do cartão do sinal (ScheduledLinkRow). A regra do expediente é do servidor. */
export function LinkWhenPicker({ value, onChange }: { value: LinkWhen | null; onChange: (v: LinkWhen) => void }) {
  const [now] = useState(() => Date.now());
  const today = todayStr(new Date(now));
  const options = linkOptions(today, addDays(today, AHEAD_DAYS), now);
  // Dia atual fora do alcance (ex.: "Na 1ª sessão" daqui a um mês): vira um botão a mais, com todas as horas
  const outside = value && !options.some((o) => o.day === value.date);
  const days = outside ? [{ day: value.date, hours: [...LINK_HOURS] }, ...options] : options;
  const hours = days.find((d) => d.day === value?.date)?.hours ?? [];
  // Hora atual que não é uma das três (ex.: abertura do salão às 08:00) também aparece, marcada
  const times = [...new Set<string>([...LINK_HOURS, ...(value ? [value.time] : [])])].sort();

  if (!days.length) return <p className="text-sm font-semibold">Não sobrou dia para agendar.</p>;
  return (
    <div className="grid gap-2">
      <div className="flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Dia do link">
        {days.map(({ day, hours: hs }) => (
          <button
            key={day}
            type="button"
            aria-pressed={value?.date === day}
            onClick={() => {
              const keep = value && hs.some((h) => h === value.time) ? value.time : hs[0]!;
              onChange({ date: day, time: keep });
            }}
            className={chip}
          >
            {linkDayLabel(day)}
          </button>
        ))}
      </div>
      <div className="flex gap-2" role="group" aria-label="Hora do link">
        {times.map((h) => (
          <button
            key={h}
            type="button"
            disabled={!value || (h !== value.time && !hours.some((x) => x === h))}
            aria-pressed={value?.time === h}
            onClick={() => value && onChange({ ...value, time: h })}
            className={`${chip} flex-1`}
          >
            {h}
          </button>
        ))}
      </div>
    </div>
  );
}
