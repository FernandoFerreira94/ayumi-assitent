"use client";

import { useId, useState } from "react";
import { GlassFill, useSurfaceGlass } from "@/components/ui/GlassFill";
import { Icon } from "@/components/ui/Icon";
import { addDays, formatMonthYear, formatShortDate } from "@/lib/dates";

const WEEK = ["D", "S", "T", "Q", "Q", "S", "S"];
const WEEK_LONG = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

/** Mês YYYY-MM deslocado `n` meses. */
const shift = (ym: string, n: number) => {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
};

/** Dias da grade do mês (semanas completas, de domingo a sábado), com os do mês vizinho apagados. */
export function monthGrid(ym: string): { date: string; inMonth: boolean }[] {
  const first = `${ym}-01`;
  const [y, m] = ym.split("-").map(Number);
  const lead = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const total = Math.ceil((lead + days) / 7) * 7;
  return Array.from({ length: total }, (_, i) => {
    const date = addDays(first, i - lead);
    return { date, inMonth: date.startsWith(ym) };
  });
}

const chip =
  "flex min-h-12 flex-1 items-center justify-center gap-1.5 rounded-full px-3 text-base font-bold transition-colors";
const chipOn = "bg-soft text-primary-text shadow-[inset_0_0_0_1.5px_var(--primary)]";
const chipOff = "bg-bg text-fg active:bg-soft md:hover:bg-soft/60";

/**
 * Campo de dia no padrão do app: atalhos Hoje e Ontem (ou Amanhã, com `ahead`) e um calendário redondo que abre ali mesmo
 * (no lugar do <input type="date"> nativo, que no desktop só abria pelo ícone e destoava do resto).
 * O valor (YYYY-MM-DD) vai num input oculto para o <form>.
 */
export function DateField({
  name,
  label,
  today,
  defaultValue,
  ahead = false,
}: {
  name: string;
  label: string;
  /** Hoje no fuso do estúdio (YYYY-MM-DD) */
  today: string;
  defaultValue?: string;
  /** Para datas futuras (ex.: bloquear horário): troca o atalho Ontem por Amanhã */
  ahead?: boolean;
}) {
  const id = useId();
  const glass = useSurfaceGlass();
  const [value, setValue] = useState(defaultValue || today);
  const [open, setOpen] = useState(false);
  /** O vidro fica até o calendário terminar de recolher. */
  const [showing, setShowing] = useState(false);
  const [month, setMonth] = useState(value.slice(0, 7));
  const near = addDays(today, ahead ? 1 : -1);
  const other = value !== today && value !== near;
  const pick = (d: string) => {
    setValue(d);
    setOpen(false);
  };

  return (
    <div className="grid gap-1 text-sm font-bold">
      <span id={`${id}-label`}>{label}</span>
      <input type="hidden" name={name} value={value} />
      <div role="group" aria-labelledby={`${id}-label`} className="flex gap-2">
        <button
          type="button"
          aria-pressed={value === today}
          onClick={() => pick(today)}
          className={`${chip} ${value === today ? chipOn : chipOff}`}
        >
          Hoje
        </button>
        <button
          type="button"
          aria-pressed={value === near}
          onClick={() => pick(near)}
          className={`${chip} ${value === near ? chipOn : chipOff}`}
        >
          {ahead ? "Amanhã" : "Ontem"}
        </button>
        <button
          type="button"
          aria-expanded={open}
          aria-controls={`${id}-cal`}
          onClick={() => {
            setMonth(value.slice(0, 7));
            setOpen((o) => !o);
          }}
          className={`${chip} ${other ? chipOn : open ? "bg-soft text-primary-text" : chipOff}`}
        >
          <Icon name="calendar" size={18} />
          <span className="truncate">{other ? formatShortDate(value).replace(/^\w+\.?,\s*/, "") : "Outro dia"}</span>
        </button>
      </div>

      {/* Abre dentro da própria folha: nada por cima, nada cortado no painel lateral do desktop */}
      <div
        id={`${id}-cal`}
        inert={!open}
        onTransitionEnd={(e) => e.target === e.currentTarget && setShowing(open)}
        className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      >
        <div className="min-h-0 overflow-hidden">
          <div data-glass-host={glass ? "" : undefined} className={`rounded-3xl p-3 ${glass ? "calendario-vidro" : "mt-2 bg-bg"}`}>
            {glass && (open || showing) ? <GlassFill kind="clear" parado /> : null}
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
                    onClick={() => pick(date)}
                    aria-pressed={sel}
                    aria-label={`${Number(date.slice(8))}, ${WEEK_LONG[i % 7]}${isToday ? ", hoje" : ""}`}
                    className={`mx-auto grid size-11 place-items-center rounded-full text-base font-bold tabular-nums ${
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
          </div>
        </div>
      </div>
    </div>
  );
}
