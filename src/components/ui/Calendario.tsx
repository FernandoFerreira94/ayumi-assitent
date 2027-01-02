"use client";

import { Icon } from "@/components/ui/Icon";
import { addDays } from "@/lib/dates";
import { GlassFill, useSurfaceGlass } from "./GlassFill";
import { useTranslations } from "next-intl";
import { useFormat } from "@/i18n/useFormat";

const DIAS = [0, 1, 2, 3, 4, 5, 6] as const;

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

/** Hoje no relógio do aparelho; só leia com o calendário aberto (nunca no HTML do servidor). */
export const localToday = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

/**
 * Calendário redondo que abre dentro da própria folha: nada por cima, nada cortado no painel lateral do desktop.
 * O mês fica com quem usa, para reabrir no dia escolhido. Com a chave do vidro, a caixa é de vidro.
 */
export function Calendario({
  id,
  open,
  shown = open,
  onClosed,
  month,
  onMonth,
  value,
  today,
  min,
  max,
  onPick,
  className = "",
  box = "",
  children,
}: {
  id: string;
  open: boolean;
  /** Conteúdo montado mesmo fechado. Padrão: só aberto. */
  shown?: boolean;
  onClosed?: () => void;
  month: string;
  onMonth: (ym: string) => void;
  value: string;
  today: string;
  min?: string;
  max?: string;
  onPick: (date: string) => void;
  className?: string;
  /** Classe da caixa sem vidro (folga em cima). */
  box?: string;
  children?: React.ReactNode;
}) {
  const datas = useFormat();
  const t = useTranslations("ui");
  const glass = useSurfaceGlass();
  const arrow = "grid size-11 place-items-center rounded-full bg-white/70 text-fg";
  return (
    <div
      id={id}
      inert={!open}
      onTransitionEnd={(e) => {
        if (e.target !== e.currentTarget) return;
        if (!open) onClosed?.();
        // Perto do fim da folha ele abriria escondido
        else if (glass) e.currentTarget.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }}
      className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"} ${className}`}
    >
      <div className="min-h-0 overflow-hidden">
        {shown ? (
          <div data-glass-host={glass ? "" : undefined} className={`rounded-3xl p-3 ${glass ? "calendario-vidro" : `${box} bg-bg`}`}>
            {glass ? <GlassFill kind="clear" parado /> : null}
            <div className="mb-2 flex items-center justify-between">
              <button type="button" aria-label={t("mesAnterior")} onClick={() => onMonth(shift(month, -1))} className={arrow}>
                <Icon name="arrowLeft" size={18} />
              </button>
              <p aria-live="polite" className="text-base font-bold">
                {datas.monthYear(`${month}-01`)}
              </p>
              <button type="button" aria-label={t("proximoMes")} onClick={() => onMonth(shift(month, 1))} className={arrow}>
                <Icon name="arrowRight" size={18} />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center">
              {DIAS.map((i) => (
                <span key={i} aria-hidden="true" className="py-1 text-xs font-bold text-muted">
                  {t(`diaLetra${i}`)}
                </span>
              ))}
              {monthGrid(month).map(({ date, inMonth }, i) => {
                const sel = date === value;
                const isToday = date === today;
                return (
                  <button
                    key={date}
                    type="button"
                    disabled={(!!min && date < min) || (!!max && date > max)}
                    onClick={() => onPick(date)}
                    aria-pressed={sel}
                    aria-label={`${Number(date.slice(8))}, ${t(`diaLongo${i % 7}`)}${isToday ? t("diaHoje") : ""}`}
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
            {children}
          </div>
        ) : null}
      </div>
    </div>
  );
}
