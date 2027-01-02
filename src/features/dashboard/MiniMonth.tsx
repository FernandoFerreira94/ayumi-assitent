"use client";

import { useFormat } from "@/i18n/useFormat";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { notify } from "@/components/feedback/toast";
import { Cartao } from "@/components/ui/Cartao";
import { Icon } from "@/components/ui/Icon";
import { calendarYear } from "@/features/calendar/actions";
import type { YearDays } from "@/features/calendar/data";
import { monthName, weekdayLetters, monthWeeks, shiftMonth } from "@/features/calendar/grid";
import { dayDots } from "@/features/appointments/agenda-grid";
import type { ServiceColor } from "@/features/services/catalog";
import { weekdayOf } from "@/features/hours/slots";
import { BOX } from "./ui";
import { orOffline } from "@/lib/or-offline";

const dots = (n: number) => Math.min(n, 3);

/**
 * Mini mês do Painel (desktop/tablet): as setas trocam o mês (outro ano busca no servidor, com
 * carregando e erro), as bolinhas mostram quantos atendimentos o dia tem e o clique troca o dia da agenda
 * ao lado, sem recarregar a página.
 */
export function MiniMonth({
  date,
  today,
  initialYear,
  closedDays,
  team,
}: {
  date: string;
  today: string;
  initialYear: YearDays;
  /** Por dia da semana (0 = domingo): salão fechado. */
  closedDays: boolean[];
  /** Empresa: profissionais ativas na ordem da equipe; as bolinhas passam a ser uma por profissional, na cor dela. */
  team?: { id: string; color: ServiceColor }[];
}) {
  const t = useTranslations("painel");
  const fmt = useFormat();
  const router = useRouter();
  const colorOf = team && new Map(team.map((p) => [p.id, p.color]));
  const [month, setMonth] = useState(date.slice(0, 7));
  const [years, setYears] = useState<Record<string, YearDays>>({ [date.slice(0, 4)]: initialYear });
  const [loading, setLoading] = useState(false);
  const [, startTransition] = useTransition();
  const year = month.slice(0, 4);
  const days = years[year];

  async function go(target: string) {
    setMonth(target);
    const y = target.slice(0, 4);
    if (years[y]) return;
    setLoading(true);
    const res = await orOffline(calendarYear(y));
    setLoading(false);
    if (res.ok) setYears((m) => ({ ...m, [y]: res.data }));
    else notify.error(res.code, () => void go(target));
  }

  const pick = (d: string) => startTransition(() => router.push(d === today ? "/agenda" : `/agenda?d=${d}`, { scroll: false }));
  const title = `${monthName(Number(month.slice(5, 7)) - 1, fmt.locale)} ${year}`;
  const arrow = "grid size-9 place-items-center rounded-full bg-surface text-primary-text shadow-sm ring-1 ring-line";

  return (
    <Cartao aria-label={t("mes.titulo")} className={BOX}>
      <div className="flex items-center gap-2 pb-2">
        <button type="button" onClick={() => void go(shiftMonth(month, -1))} aria-label={t("mes.anterior")} className={arrow}>
          <Icon name="arrowRight" size={16} className="rotate-180" />
        </button>
        <h2 className="flex-1 text-center text-base font-bold" aria-live="polite">
          {title}
        </h2>
        <button type="button" onClick={() => void go(shiftMonth(month, 1))} aria-label={t("mes.proximo")} className={arrow}>
          <Icon name="arrowRight" size={16} />
        </button>
        {month !== today.slice(0, 7) || date !== today ? (
          <button
            type="button"
            onClick={() => {
              void go(today.slice(0, 7));
              pick(today);
            }}
            className="min-h-9 rounded-full bg-soft px-3 text-sm font-bold text-primary-text"
          >
            {t("hoje")}
          </button>
        ) : null}
      </div>
      <div aria-busy={loading} className={`grid grid-cols-7 gap-0.5 text-center transition-opacity ${loading ? "opacity-50" : ""}`}>
        <div className="contents">
          {weekdayLetters(fmt.locale).map((w, i) => (
            <span key={i} aria-hidden="true" className="py-1 text-[11px] font-bold text-muted">
              {w}
            </span>
          ))}
        </div>
        {monthWeeks(month).map((week, wi) => (
          <div key={wi} className="contents">
            {week.map((d, i) => {
              if (!d) return <span key={i} />;
              const n = days?.[d]?.n ?? 0;
              const isToday = d === today;
              const selected = d === date;
              const closed = closedDays[weekdayOf(d)] && n === 0;
              const colors = colorOf ? dayDots((days?.[d]?.pros ?? []).map((professionalId) => ({ professionalId })), colorOf) : [];
              return (
                <button
                  key={d}
                  type="button"
                  aria-current={selected ? "date" : undefined}
                  aria-label={`${Number(d.slice(8))}${n ? `, ${t("atendimentos", { n })}` : ""}${closed ? `, ${t("diaFechado")}` : ""}`}
                  onClick={() => pick(d)}
                  className={`relative min-h-10 rounded-xl pb-2 pt-1.5 text-sm font-bold tabular-nums transition-colors hover:bg-soft ${
                    isToday ? "bg-[var(--rose)] text-white hover:bg-[var(--rose)]" : closed ? "text-muted/50" : ""
                  } ${selected && !isToday ? "ring-2 ring-primary ring-inset" : ""}`}
                >
                  {Number(d.slice(8))}
                  {n ? (
                    <span aria-hidden="true" className="absolute inset-x-0 bottom-1 flex justify-center gap-0.5">
                      {colors.length
                        ? colors.map((c) => (
                            <i
                              key={c}
                              className={`size-1 rounded-full ${isToday ? "ring-1 ring-white" : ""}`}
                              style={{ background: `var(--svc-${c})` }}
                            />
                          ))
                        : Array.from({ length: dots(n) }, (_, k) => (
                            <i key={k} className={`size-1 rounded-full ${isToday ? "bg-white" : "bg-primary"}`} />
                          ))}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <p className="pt-2 text-xs font-semibold text-muted">{t("mes.dica")}</p>
    </Cartao>
  );
}
