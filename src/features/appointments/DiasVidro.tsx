"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { GlassFill } from "@/components/ui/GlassFill";
import { seguirVidro } from "@/components/ui/seguirVidro";
import { Vidro } from "@/components/ui/Vidro";
import { formatMonthYear } from "@/lib/dates";
import { weekdayOf } from "@/features/hours/slots";
import { monthWeeks, stepDay } from "./dias";
import { RefreshButton } from "./RefreshButton";
import { dayHref, DayLink, DayPill, WEEKDAYS, WeekScroller, type WeekDay } from "./WeekScroller";

/** Quanto o cartão cresce ao abrir o mês: cinco linhas a mais e a folga da mola. */
const SLACK = { y: 260, fixedWidth: true } as const;
/** Arrasto lateral mínimo, em px, para trocar de mês. */
const SWIPE_PX = 50;

/**
 * Dias do Painel em vidro: a faixa da semana que abre no mês, no mesmo lugar. Continua deslizando com o dedo, com os
 * dias fechados em cinza e as bolinhas de quem atende. As setas escolhem o dia (`stepDay`), como deslizar já fazia.
 */
export function DiasVidro({
  date,
  today,
  weeks,
  summary,
  base,
  sel,
  onSel,
}: {
  date: string;
  today: string;
  weeks: WeekDay[][];
  summary: string;
  base: string;
  sel: string;
  onSel: (d: string) => void;
}) {
  const router = useRouter();
  const card = useRef<HTMLElement>(null);
  const [view, setView] = useState<"week" | "month">("week");
  // O mês continua montado enquanto encolhe até a semana
  const [closing, setClosing] = useState(false);
  const month = view === "month";

  const step = (dir: 1 | -1) => {
    const next = stepDay(sel, dir, view, today);
    onSel(next);
    router.push(dayHref(next, today, base, false), { scroll: false });
  };
  const toggle = () => {
    if (!month) {
      setClosing(false);
      setView("month");
      return;
    }
    setView("week");
    setClosing(!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  };
  const rows = monthWeeks(sel).length;
  useEffect(() => seguirVidro(card.current), [view, rows]);

  return (
    <div className="mb-3">
      <nav ref={card} aria-label="Dias da semana" data-glass-host="" className="dias-vidro glass">
        <GlassFill kind="clear" parado slack={SLACK} />
        <div className="flex items-center gap-2 pb-1 pl-2">
          <p className="min-w-0 flex-1 truncate text-[15px] font-bold" aria-live="polite">
            {formatMonthYear(sel)}
          </p>
          <RoundButton label={month ? "Mês anterior" : "Semana anterior"} d="m14.5 5.5-6.5 6.5 6.5 6.5" onClick={() => step(-1)} />
          <RoundButton label={month ? "Próximo mês" : "Próxima semana"} d="m9.5 5.5 6.5 6.5-6.5 6.5" onClick={() => step(1)} />
          <RoundButton
            label={month ? "Mostrar a semana" : "Mostrar o mês"}
            d="m5.5 9.5 6.5 6.5 6.5-6.5"
            open={month}
            onClick={toggle}
          />
        </div>
        <div aria-hidden="true" className="dias-letras">
          {WEEKDAYS.map((d, i) => (
            <span key={i}>{d}</span>
          ))}
        </div>
        {month || closing ? (
          <Month
            sel={sel}
            today={today}
            weeks={weeks}
            base={base}
            onSel={onSel}
            onSwipe={step}
            closing={closing}
            onClosed={() => setClosing(false)}
          />
        ) : (
          <WeekScroller date={date} today={today} weeks={weeks} base={base} sel={sel} onSel={onSel} pill />
        )}
      </nav>
      <div className="flex items-center gap-2 pt-2.5">
        <p className="mr-auto min-w-0 text-xs font-bold" aria-live="polite">
          <Link
            href="/financeiro"
            aria-label={`${summary}. Ver financeiro`}
            className="glass relative inline-flex min-h-8 items-center rounded-full px-3 py-1 before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']"
          >
            {summary} ›
          </Link>
        </p>
        <RefreshButton vidro />
        <Link href={base} scroll={false} onClick={() => onSel(today)} data-glass-host="" className="vidro vidro-claro dias-botao px-4 text-[13px] font-bold">
          <Vidro />
          Hoje
        </Link>
      </div>
    </div>
  );
}

function RoundButton({ label, d, open, onClick }: { label: string; d: string; open?: boolean; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} aria-expanded={open} data-glass-host="" className="vidro vidro-claro dias-botao">
      <Vidro />
      <svg
        viewBox="0 0 24 24"
        className={`size-[18px] transition-transform duration-300 motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={d} />
      </svg>
    </button>
  );
}

/** O mês do dia escolhido, que abre e fecha em volta da semana dele. */
function Month({
  sel,
  today,
  weeks,
  base,
  onSel,
  onSwipe,
  closing,
  onClosed,
}: {
  sel: string;
  today: string;
  weeks: WeekDay[][];
  base: string;
  onSel: (d: string) => void;
  onSwipe: (dir: 1 | -1) => void;
  closing: boolean;
  onClosed: () => void;
}) {
  const touch = useRef<{ x: number; y: number } | null>(null);
  const known = new Map(weeks.flat().map((d) => [d.date, d]));
  // Fora da janela que veio do servidor: aparece na hora, com o fechado do dia da semana e sem bolinha até a resposta
  const dayOf = (d: string): WeekDay => known.get(d) ?? { date: d, has: false, closed: !!weeks[0]?.[weekdayOf(d)]?.closed };
  const rows = monthWeeks(sel);
  const row = rows.findIndex((w) => w.includes(sel));
  return (
    <div
      className="dias-mes"
      data-passa-nao=""
      data-fechando={closing || undefined}
      style={{ "--linhas": rows.length, "--linha": row } as React.CSSProperties}
      onAnimationEnd={(e) => {
        if (closing && e.target === e.currentTarget) onClosed();
      }}
      onTouchStart={(e) => {
        touch.current = { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY };
      }}
      onTouchEnd={(e) => {
        const from = touch.current;
        touch.current = null;
        if (!from) return;
        const dx = e.changedTouches[0].clientX - from.x;
        const dy = e.changedTouches[0].clientY - from.y;
        if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > 2 * Math.abs(dy)) onSwipe(dx < 0 ? 1 : -1);
      }}
    >
      {/* key: em outro mês o círculo já nasce no lugar, sem atravessar a grade */}
      <div key={sel.slice(0, 7)} className="dias-grade">
        <DayPill col={rows[row].indexOf(sel)} row={row} today={sel === today} />
        {rows.flat().map((d) => (
          <DayLink key={d} day={dayOf(d)} today={today} sel={sel} onSel={onSel} base={base} outside={d.slice(0, 7) !== sel.slice(0, 7)} />
        ))}
      </div>
    </div>
  );
}
