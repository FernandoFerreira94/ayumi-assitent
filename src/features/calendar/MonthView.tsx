import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { useTranslations } from "next-intl";
import { useFormat } from "@/i18n/useFormat";
import type { YearDays } from "./data";
import { MAX_PILLS, monthName, monthWeeks, weekdayLetters } from "./grid";

/** Siglas dos dias da semana. Uma linha só, acima dos meses: aparece com a tela e não se mexe ao trocar de mês. */
export function WeekdayRow() {
  const { locale } = useFormat();
  return (
    <div className="cal-wk" aria-hidden="true">
      {weekdayLetters(locale).map((w, i) => (
        <span key={i}>{w}</span>
      ))}
    </div>
  );
}

/** Mês em grade: título, número do dia e uma pílula por atendimento (nome da cliente). Toque abre o dia. */
export function MonthGrid({
  month,
  days,
  today,
  closedWeekdays,
  pendingDay,
  onDay,
}: {
  month: string;
  /** undefined = o ano ainda está carregando. */
  days: YearDays | undefined;
  today: string;
  /** Dias da semana (0 = domingo) em que o salão não abre. */
  closedWeekdays: number[];
  pendingDay?: string | null;
  onDay: (day: string, el: HTMLElement) => void;
}) {
  const t = useTranslations("painel");
  const fmt = useFormat();
  const thisMonth = today.slice(0, 7) === month;
  const otherYear = month.slice(0, 4) !== today.slice(0, 4);
  return (
    <div>
      <h2 className={`px-1 pb-1 text-[34px] font-bold leading-tight ${thisMonth ? "text-rose" : ""}`}>
        {monthName(Number(month.slice(5, 7)) - 1, fmt.locale)}
        {otherYear ? <span className="ml-2 text-[20px] font-bold text-muted">{month.slice(0, 4)}</span> : null}
      </h2>
      <div className="cal-month" data-loading={days ? undefined : true}>
        {monthWeeks(month)
          .flat()
          .map((day, i) => {
            if (!day) return <span key={i} className="cal-cell" data-out aria-hidden="true" />;
            const info = days?.[day];
            const n = info?.n ?? 0;
            const x = info?.x ?? 0;
            const total = n + x;
            const pills = info?.pills ?? [];
            return (
              <Link
                key={day}
                href={`/calendario?d=${day}`}
                scroll={false}
                prefetch={false}
                draggable={false}
                onClick={(e) => {
                  if (e.metaKey || e.ctrlKey) return;
                  e.preventDefault();
                  onDay(day, e.currentTarget);
                }}
                className="cal-cell"
                data-zoom={`d${day}`}
                data-today={day === today || undefined}
                data-pending={pendingDay === day || undefined}
                data-closed={closedWeekdays.includes(i % 7) || undefined}
                aria-label={`${fmt.dayTitle(day)}${day === today ? ` ${t("hojeParenteses")}` : ""}${days ? `, ${n === 0 ? t("semAtendimentos") : t("atendimentos", { n })}${x ? `, ${t("eventosDeFora", { n: x })}` : ""}` : ""}`}
              >
                <b>{Number(day.slice(8))}</b>
                {pills.slice(0, total > MAX_PILLS ? MAX_PILLS - 1 : MAX_PILLS).map((a, k) =>
                  a.ext ? (
                    <span key={k} className="cal-pill" data-ext={a.ext}>
                      <Icon name={a.ext === "google" ? "google" : "phone"} size={8} />
                      {a.name}
                    </span>
                  ) : (
                    <span key={k} className="cal-pill" data-color={a.color} data-st={a.st}>
                      {a.name}
                    </span>
                  ),
                )}
                {total > MAX_PILLS ? <span className="cal-more">+{total - (MAX_PILLS - 1)}</span> : null}
              </Link>
            );
          })}
      </div>
    </div>
  );
}
