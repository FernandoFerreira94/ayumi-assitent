"use client";

import { useTranslations } from "next-intl";
import { Vidro } from "@/components/ui/Vidro";
import { BotaoLink } from "@/components/ui/Botao";
import { useGlass } from "@/features/glass/useGlass";

const chev = (d: string) => (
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
    <path d={d} />
  </svg>
);

/** Topo das visões de mês e ano: voltar em pílula (zoom de saída) e setas para o vizinho (deslizam). */
export function CalendarBar({
  back,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
  loading,
  onToday,
}: {
  back?: { label: string; aria: string; onClick: () => void };
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
  loading?: boolean;
  /** Em vidro, "Hoje" fica entre as setas e o botão solto (TodayFab) sai. */
  onToday: () => void;
}) {
  const t = useTranslations("painel");
  const glass = useGlass();
  return (
    <div className="mb-1 flex min-h-11 items-center justify-between gap-2">
      {back ? (
        <button
          type="button"
          onClick={back.onClick}
          aria-label={back.aria}
          data-glass-host={glass ? "" : undefined}
          className={`${glass ? "vidro vidro-claro topo-voltar" : "btn-glass flex items-center gap-1"} min-h-11 rounded-full pl-3 pr-4 text-[15px] font-bold text-primary-text`}
        >
          {glass ? <Vidro /> : null}
          {chev("M15 5l-7 7 7 7")}
          {back.label}
        </button>
      ) : (
        <span />
      )}
      <div className="flex items-center gap-2">
        {loading ? <span className="spin" role="status" aria-label={t("calendario.carregando")} /> : null}
        <div data-glass-host={glass ? "" : undefined} className={glass ? "vidro vidro-claro topo-setas" : "btn-glass flex items-center rounded-full"}>
          {glass ? <Vidro /> : null}
          <button
            type="button"
            onClick={onPrev}
            aria-label={prevLabel}
            className="grid size-11 place-content-center text-primary-text"
          >
            {chev("M15 5l-7 7 7 7")}
          </button>
          {glass ? (
            <button type="button" onClick={onToday} className="min-h-11 px-4 text-[15px] font-bold text-primary-text">
              {t("hoje")}
            </button>
          ) : null}
          <button
            type="button"
            onClick={onNext}
            aria-label={nextLabel}
            className="grid size-11 place-content-center text-primary-text"
          >
            {chev("M9 5l7 7-7 7")}
          </button>
        </div>
      </div>
    </div>
  );
}

/** "Hoje" flutuante no canto, como no Calendário do iPhone. */
export function TodayFab({ href, onClick }: { href: string; onClick?: () => void }) {
  const t = useTranslations("painel");
  // Em vidro o "Hoje" já está no topo
  if (useGlass()) return null;
  return (
    <BotaoLink
      href={href}
      scroll={false}
      onClick={
        onClick
          ? (e) => {
              e.preventDefault();
              onClick();
            }
          : undefined
      }
      className="btn-glass cal-fab flex min-h-11 items-center rounded-full px-5 text-[15px] font-bold text-primary-text"
    >
      {t("hoje")}
    </BotaoLink>
  );
}
