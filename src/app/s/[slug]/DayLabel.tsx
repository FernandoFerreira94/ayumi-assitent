import { dayMonth, weekdayShort } from "./dates";

/** "sáb" em cima de "26/12", nas escolhas de dia. */
export function DayLabel({ date }: { date: string }) {
  return (
    <>
      <span className="text-xs font-semibold">{weekdayShort(date)}</span>
      <span>{dayMonth(date)}</span>
    </>
  );
}
