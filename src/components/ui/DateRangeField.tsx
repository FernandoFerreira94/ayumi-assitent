"use client";

import { useId, useState } from "react";
import { monthGrid } from "@/components/ui/DateField";
import { Icon } from "@/components/ui/Icon";
import { formatMonthYear, formatShortDate } from "@/lib/dates";

const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEK_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const shift = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Hoje no relógio do aparelho; só é lido com o calendário aberto (nunca no HTML do servidor). */
const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

type Which = "start" | "end";

/**
 * Par de datas opcionais (início e fim) no mesmo calendário redondo do DateField, no lugar do <input type="date">
 * nativo. Valores em YYYY-MM-DD; vazio = sem data. O fim não aceita dia antes do início.
 */
export function DateRangeField({
  startLabel,
  endLabel,
  startsOn,
  endsOn,
  onStartsOn,
  onEndsOn,
  invalid,
}: {
  startLabel: string;
  endLabel: string;
  startsOn: string;
  endsOn: string;
  onStartsOn: (v: string) => void;
  onEndsOn: (v: string) => void;
  invalid?: string | null;
}) {
  const id = useId();
  const [open, setOpen] = useState<Which | null>(null);
  const [month, setMonth] = useState("");
  const today = open ? localToday() : "";
  const value = open === "start" ? startsOn : endsOn;
  const min = open === "end" ? startsOn : "";

  const toggle = (w: Which) => {
    if (open === w) return setOpen(null);
    const v = w === "start" ? startsOn : endsOn;
    setMonth((v || (w === "end" && startsOn) || localToday()).slice(0, 7));
    setOpen(w);
  };
  const set = (v: string) => {
    (open === "start" ? onStartsOn : onEndsOn)(v);
    setOpen(null);
  };

  const trigger = (w: Which, label: string, v: string, bad: boolean) => (
    <div className="grid min-w-0 gap-1.5">
      <span id={`${id}-${w}`} className="text-sm font-bold">
        {label}
      </span>
      <button
        type="button"
        aria-labelledby={`${id}-${w}`}
        aria-expanded={open === w}
        aria-controls={`${id}-cal`}
        onClick={() => toggle(w)}
        className={`flex min-h-12 w-full items-center gap-2 rounded-2xl border bg-surface px-3 text-base font-semibold ${
          open === w || bad ? "border-primary" : "border-line"
        } ${v ? "text-fg" : "text-muted"}`}
      >
        <Icon name="calendar" size={18} />
        <span className="truncate">{v ? formatShortDate(v).replace(/^\w+\.?,\s*/, "") : "Escolher dia"}</span>
      </button>
    </div>
  );

  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        {trigger("start", startLabel, startsOn, invalid === "startsOn")}
        {trigger("end", endLabel, endsOn, invalid === "endsOn")}
      </div>
      <div
        id={`${id}-cal`}
        inert={!open}
        className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          {open ? (
            <div className="rounded-3xl bg-bg p-3">
              <div className="mb-2 flex items-center justify-between">
                <button
                  type="button"
                  aria-label="Mês anterior"
                  onClick={() => setMonth((m) => shift(m, -1))}
                  className="grid size-11 place-items-center rounded-full bg-white/70 text-fg"
                >
                  <Icon name="arrowLeft" size={18} />
                </button>
                <p aria-live="polite" className="text-base font-bold">
                  {formatMonthYear(`${month}-01`)}
                </p>
                <button
                  type="button"
                  aria-label="Próximo mês"
                  onClick={() => setMonth((m) => shift(m, 1))}
                  className="grid size-11 place-items-center rounded-full bg-white/70 text-fg"
                >
                  <Icon name="arrowRight" size={18} />
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1 text-center">
                {WEEK.map((w, i) => (
                  <span key={i} aria-hidden="true" className="py-1 text-xs font-bold text-muted">
                    {w}
                  </span>
                ))}
                {monthGrid(month).map(({ date, inMonth }, i) => {
                  const sel = date === value;
                  const isToday = date === today;
                  return (
                    <button
                      key={date}
                      type="button"
                      disabled={!!min && date < min}
                      onClick={() => set(date)}
                      aria-pressed={sel}
                      aria-label={`${Number(date.slice(8))}, ${WEEK_LONG[i % 7]}${isToday ? ", hoje" : ""}`}
                      className={`mx-auto grid size-11 place-items-center rounded-full text-base font-bold tabular-nums disabled:opacity-30 ${
                        sel
                          ? "bg-primary text-on-primary"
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
              {value ? (
                <button
                  type="button"
                  onClick={() => set("")}
                  className="mt-2 min-h-11 w-full rounded-full text-sm font-bold text-muted"
                >
                  Sem data
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
