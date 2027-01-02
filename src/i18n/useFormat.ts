"use client";

import { useContext, useMemo } from "react";
import * as dates from "@/lib/dates";
import { RequestedLocale } from "./ClientMessages";

/** As funções de `lib/dates` no idioma da pessoa. */
export function useFormat() {
  const locale = useContext(RequestedLocale);
  return useMemo(
    () => ({
      time: (d: Date) => dates.formatTime(d, locale),
      dayTitle: (date: string) => dates.formatDayTitle(date, locale),
      monthYear: (date: string) => dates.formatMonthYear(date, locale),
      shortDate: (date: string) => dates.formatShortDate(date, locale),
      calendarTitle: (date: string) => dates.formatCalendarTitle(date, locale),
      relativeDay: (d: Date, now = new Date()) => dates.relativeDayLabel(d, now, locale),
      money: dates.formatBRL,
      locale,
    }),
    [locale],
  );
}
