"use client";

import { useTranslations } from "next-intl";
import { hhmm, minuteOf } from "@/features/appointments/timeline";
import type { DayLine } from "./day-line";
import { useNow } from "./use-now";

/** O dia inteiro numa faixa: quantos faltam, quando termina e cada atendimento na cor do serviço. */
export function DayBar({ line, count, isToday }: { line: DayLine; count: number; isToday: boolean }) {
  const t = useTranslations("painel");
  const now = useNow();
  const { start, end } = line.window;
  const pct = (m: number) => Math.max(0, Math.min(100, ((m - start) / (end - start)) * 100));
  const title = isToday
    ? `${count === 1 ? "Falta" : "Faltam"} ${count}`
    : `${count} ${count === 1 ? "atendimento" : "atendimentos"}`;
  const hour = (m: number) => `${hhmm(m).slice(0, 2)}h`;

  return (
    <div>
      <div className="next-day-title">
        <b>{title}</b>
        {line.items.length ? <span>{t("barra.termina")}{" "}{hhmm(Math.max(...line.items.map((i) => i.end)))}</span> : null}
      </div>
      <div className="next-bar" role="img" aria-label={`Horários ocupados entre ${hhmm(start)} e ${hhmm(end)}`}>
        {line.items.map((i) => (
          <i
            key={i.id}
            className={i.done ? "is-done" : undefined}
            style={{ left: `${pct(i.start)}%`, width: `calc(${pct(i.end) - pct(i.start)}% - 2px)`, background: `var(--svc-${i.color})` }}
          />
        ))}
        {isToday && now ? <u style={{ left: `${pct(minuteOf(now))}%` }} /> : null}
      </div>
      <div className="next-ruler" aria-hidden="true">
        <span>{hour(start)}</span>
        <span>{hour(Math.round((start + end) / 120) * 60)}</span>
        <span>{hour(end)}</span>
      </div>
    </div>
  );
}
