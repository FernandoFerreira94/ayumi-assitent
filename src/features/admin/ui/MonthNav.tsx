import Link from "next/link";
import { Icon } from "@/components/ui/Icon";
import { isCurrentMonth, shiftMonth } from "../month";
import { fmtMonthLong } from "./format";

const arrow =
  "grid size-11 place-items-center rounded-full border border-line bg-surface text-fg focus-visible:outline-2 focus-visible:outline-primary";

/** Seletor de mês do painel (?mes=YYYY-MM): só olha para trás, o mês atual é o limite. */
export function MonthNav({ basePath, month, now }: { basePath: string; month: string; now: Date }) {
  const prev = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return (
    <nav aria-label="Mês" className="admin-month flex items-center justify-between gap-2 border-b border-line px-3 py-2 md:justify-start">
      <Link href={`${basePath}?mes=${prev}`} aria-label={`Mês anterior, ${fmtMonthLong(prev)}`} className={arrow}>
        <span className="rotate-90"><Icon name="arrowDown" size={18} /></span>
      </Link>
      <p className="min-w-44 text-center font-brand text-xl text-primary-text" aria-live="polite">{fmtMonthLong(month)}</p>
      {isCurrentMonth(month, now) ? (
        <span aria-hidden="true" className={`${arrow} opacity-40`}>
          <span className="-rotate-90"><Icon name="arrowDown" size={18} /></span>
        </span>
      ) : (
        <Link href={`${basePath}?mes=${next}`} aria-label={`Próximo mês, ${fmtMonthLong(next)}`} className={arrow}>
          <span className="-rotate-90"><Icon name="arrowDown" size={18} /></span>
        </Link>
      )}
    </nav>
  );
}
