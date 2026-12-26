"use client";

import Link from "next/link";
import { BotaoLink } from "@/components/ui/Botao";
import { useState } from "react";
import { formatCalendarTitle, formatMonthYear } from "@/lib/dates";
import { useCalendarNav } from "@/features/calendar/nav";
import { useGlass } from "@/features/glass/useGlass";
import { DiasVidro } from "./DiasVidro";
import { MonthPicker } from "./MonthPicker";
import { RefreshButton } from "./RefreshButton";
import { WeekScroller, type WeekDay } from "./WeekScroller";

/**
 * Semanas (domingo a sábado) em rolagem lateral contínua, com encaixe de uma semana por vez.
 * Ao parar numa semana, escolhe o mesmo dia da semana nela. Hoje/o dia escolhido já abre visível.
 */
export function WeekStrip({
  date,
  today,
  weeks,
  summary,
  base = "/calendario",
  calendar = false,
}: {
  date: string;
  today: string;
  /** Janela de semanas ao redor do dia escolhido; a rolagem vai além dela recentralizando. */
  weeks: WeekDay[][];
  summary: string;
  /** Página que recebe o dia escolhido (?d=): Painel ou Calendário. */
  base?: string;
  /** No Calendário: botão voltar para o mês e título do dia, como no iPhone. */
  calendar?: boolean;
}) {
  // Dentro do Calendário, voltar ao mês é zoom na mesma tela, sem ir ao servidor
  const nav = useCalendarNav();
  // Seleção otimista: o dia acende no toque, sem esperar o servidor
  const [sel, setSel] = useState(date);
  const [prevDate, setPrevDate] = useState(date);
  if (prevDate !== date) {
    setPrevDate(date);
    setSel(date);
  }
  const glass = useGlass();
  if (glass && !calendar) {
    return <DiasVidro date={date} today={today} weeks={weeks} summary={summary} base={base} sel={sel} onSel={setSel} />;
  }

  return (
    <div className="mb-3">
      <div className="mb-1 flex min-h-11 items-center justify-between gap-3 px-1">
        {calendar ? (
          <BotaoLink
            href={`/calendario?v=mes&m=${date.slice(0, 7)}`}
            scroll={false}
            onClick={(e) => {
              if (!nav) return;
              e.preventDefault();
              nav.toMonth(date.slice(0, 7), date);
            }}
            aria-label={`Voltar para o mês de ${formatMonthYear(date)}`}
            className="btn-glass flex min-h-11 items-center gap-1 rounded-full pl-3 pr-4 text-[15px] font-bold text-primary-text"
          >
            <svg
              viewBox="0 0 24 24"
              className="size-5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M15 5l-7 7 7 7" />
            </svg>
            {formatMonthYear(date).split(" de ")[0]}
          </BotaoLink>
        ) : (
          <MonthPicker date={date} today={today} base={base} />
        )}
        <BotaoLink
          href={calendar ? `${base}?d=${today}` : base}
          scroll={false}
          onClick={() => setSel(today)}
          className="btn-glass min-h-11 rounded-full px-4 text-[13px] font-bold leading-[44px] text-primary-text"
        >
          Hoje
        </BotaoLink>
      </div>
      <nav aria-label="Dias da semana" className="wk-days glass">
        <WeekScroller date={date} today={today} weeks={weeks} base={base} calendar={calendar} sel={sel} onSel={setSel} />
      </nav>
      {/* Título centrado; o "Atualizar" fica colado à direita (no Calendário na linha do dia, no Painel na do resumo) */}
      {calendar ? (
        <div className="relative pt-3">
          <h2 className="px-12 text-center text-[15px] font-bold leading-8">{formatCalendarTitle(date)}</h2>
          <RefreshButton className="absolute -right-1.5 top-1.5" />
        </div>
      ) : null}
      {/* O resumo do dia leva ao Financeiro; a pílula é pequena, mas o toque pega 44px de altura */}
      <div className="relative pt-1.5">
        <p className="px-12 text-center text-xs font-bold text-muted" aria-live="polite">
          <Link href="/financeiro" aria-label={`${summary}. Ver financeiro`} className="glass relative inline-flex min-h-8 items-center rounded-full px-3 py-1 text-fg before:absolute before:-inset-y-1.5 before:inset-x-0 before:content-['']">
            {summary} ›
          </Link>
        </p>
        {calendar ? null : <RefreshButton className="absolute -right-1.5 top-0" />}
      </div>
    </div>
  );
}
