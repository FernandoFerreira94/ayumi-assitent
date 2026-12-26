"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useLayoutEffect, useRef } from "react";
import { formatDayTitle } from "@/lib/dates";
import type { ServiceColor } from "@/features/services/catalog";

export const WEEKDAYS = ["D", "S", "T", "Q", "Q", "S", "S"];
/** Tempo parado depois de rolar para considerar que a semana foi escolhida. */
const SETTLE_MS = 140;

/** `dots`: no plano Empresa, a cor de cada profissional com atendimento no dia. */
export type WeekDay = { date: string; has: boolean; closed: boolean; dots?: ServiceColor[] };

// No Calendário a URL sem ?d= abre o mês, então o dia (inclusive hoje) sempre leva ?d=
export const dayHref = (day: string, today: string, base: string, calendar: boolean) =>
  day === today && !calendar ? base : `${base}?d=${day}`;

/** Um dia da faixa ou do mês: letra, número e bolinhas. */
export function DayLink({
  day,
  today,
  sel,
  onSel,
  base,
  calendar = false,
  outside,
}: {
  day: WeekDay;
  today: string;
  sel: string;
  onSel: (d: string) => void;
  base: string;
  calendar?: boolean;
  /** Dia do mês vizinho que completa a semana (só no mês aberto). */
  outside?: boolean;
}) {
  const isToday = day.date === today;
  return (
    <Link
      href={dayHref(day.date, today, base, calendar)}
      scroll={false}
      draggable={false}
      onClick={() => onSel(day.date)}
      className="wk-d"
      data-today={isToday || undefined}
      data-has={day.has || undefined}
      data-closed={day.closed || undefined}
      data-outside={outside || undefined}
      aria-current={day.date === sel ? "date" : undefined}
      aria-label={`${formatDayTitle(day.date)}${isToday ? " (hoje)" : ""}${day.closed ? ", estabelecimento fechado" : ""}`}
    >
      <small>{WEEKDAYS[new Date(`${day.date}T12:00:00`).getDay()]}</small>
      <b>{Number(day.date.slice(8))}</b>
      {day.dots?.length ? (
        <span className="wk-dots" data-dots={day.dots.join(" ")} aria-hidden="true">
          {day.dots.map((c) => (
            <i key={c} style={{ background: `var(--svc-${c})` }} />
          ))}
        </span>
      ) : (
        <i aria-hidden="true" />
      )}
    </Link>
  );
}

/** Rolagem lateral das semanas, uma por encaixe. Ao parar numa semana, escolhe o mesmo dia da semana nela. */
export function WeekScroller({
  date,
  today,
  weeks,
  base,
  calendar = false,
  sel,
  onSel,
  pill = false,
}: {
  date: string;
  today: string;
  weeks: WeekDay[][];
  base: string;
  calendar?: boolean;
  sel: string;
  onSel: (d: string) => void;
  /** Círculo que viaja até o dia escolhido (dias em vidro). */
  pill?: boolean;
}) {
  const router = useRouter();
  const scroller = useRef<HTMLDivElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const weekIdx = (d: string) => weeks.findIndex((w) => w.some((x) => x.date === d));

  // Posiciona na semana do dia escolhido antes de pintar (abertura e recentralização depois de rolar)
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el) {
      const i = weekIdx(date);
      if (i >= 0) el.scrollLeft = i * el.clientWidth;
      el.dataset.ready = "1"; // direto no DOM: o React não gerencia este atributo
      // A resposta pode chegar no meio da rolagem suave das setas. O navegador anima fora da página e ainda soma o último
      // pedaço depois do valor acima: a faixa parava entre duas semanas. Confere por alguns quadros
      if (pill && i >= 0) {
        let left = 6;
        let frame = requestAnimationFrame(function check() {
          if (Math.abs(el.scrollLeft - i * el.clientWidth) > 1) el.scrollLeft = i * el.clientWidth;
          if (--left) frame = requestAnimationFrame(check);
        });
        return () => cancelAnimationFrame(frame);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [date, weeks]);

  // A largura muda depois de pintar (barra de rolagem, caixas do Painel no desktop chegando): volta para a semana escolhida
  useLayoutEffect(() => {
    const el = scroller.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    let width = el.clientWidth;
    const ro = new ResizeObserver(() => {
      if (!el.clientWidth || el.clientWidth === width) return;
      width = el.clientWidth;
      const i = weekIdx(sel);
      if (i >= 0) el.scrollLeft = i * el.clientWidth;
    });
    ro.observe(el);
    return () => ro.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, weeks]);

  // As setas e o "Hoje" do vidro escolhem o dia por fora: a faixa desliza até a semana dele
  useEffect(() => {
    const el = scroller.current;
    const i = weekIdx(sel);
    if (!pill || !el?.clientWidth || i < 0 || Math.round(el.scrollLeft / el.clientWidth) === i) return;
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo({ left: i * el.clientWidth, behavior: still ? "auto" : "smooth" });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, pill]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const onScroll = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      const el = scroller.current;
      if (!el || !el.clientWidth) return;
      const page = Math.round(el.scrollLeft / el.clientWidth);
      const cur = weekIdx(sel);
      if (page === cur || !weeks[page]) return;
      const dow = weeks[cur >= 0 ? cur : 0].findIndex((x) => x.date === sel);
      const next = weeks[page][Math.max(dow, 0)].date;
      onSel(next);
      router.push(dayHref(next, today, base, calendar), { scroll: false });
    }, SETTLE_MS);
  };

  return (
    <div ref={scroller} className="wk-scroll" onScroll={onScroll}>
      {weeks.map((week) => {
        const col = pill ? week.findIndex((d) => d.date === sel) : -1;
        return (
          <div key={week[0].date} className="wk-week">
            {col >= 0 ? <DayPill col={col} row={0} today={sel === today} /> : null}
            {week.map((d) => (
              <DayLink key={d.date} day={d} today={today} sel={sel} onSel={onSel} base={base} calendar={calendar} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

/** Círculo do dia escolhido: vermelho quando é hoje, roxo nos outros. */
export function DayPill({ col, row, today }: { col: number; row: number; today: boolean }) {
  return (
    <span
      aria-hidden="true"
      className="dias-pilula"
      data-hoje={today || undefined}
      style={{ "--col": col, "--row": row } as React.CSSProperties}
    >
      <span />
    </span>
  );
}
