import Link from "next/link";
import { formatDayTitle } from "@/lib/dates";
import { shortDayLabel } from "./custom-slots";

export type StripDay = { date: string; count: number; off: boolean };

/** Celular: os 7 dias lado a lado, com a contagem de vagas. Um dia por vez na tela. */
export function DayStrip({ days, selected, href }: { days: StripDay[]; selected: string; href: (date: string) => string }) {
  return (
    <nav aria-label="Dia" className="mb-3 grid grid-cols-7 gap-1">
      {days.map((d) => {
        const on = d.date === selected;
        const [weekday] = shortDayLabel(d.date).split(/[ ,]/);
        return (
          <Link
            key={d.date}
            href={href(d.date)}
            replace
            scroll={false}
            aria-current={on ? "date" : undefined}
            aria-label={`${formatDayTitle(d.date)}: ${d.off ? "folga" : `${d.count} vagas`}`}
            className={`grid min-h-16 content-center justify-items-center rounded-2xl text-xs font-bold ${on ? "btn-tint" : "btn-glass"} ${d.off && !on ? "opacity-50" : ""}`}
          >
            <span className="capitalize">{weekday}</span>
            <span className="text-base">{Number(d.date.slice(8))}</span>
            <span className="text-[10px]">{d.off ? "folga" : d.count}</span>
          </Link>
        );
      })}
    </nav>
  );
}
