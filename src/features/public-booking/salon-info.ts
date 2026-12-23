/** "Sobre o salão" do link público: expediente em texto. Puro: a leitura do banco fica em `public.ts`. */
import { weekdayOf, type Day } from "@/features/hours/slots";
import { formatTime, todayStr } from "@/lib/dates";

export type SalonInfo = {
  todayText: string; // "Atende hoje até 18:00" | "Hoje não atende"
  openToday: boolean; // ainda atende hoje (cor do texto acima)
  hours: { days: string; time: string }[]; // { days: "Seg a sáb", time: "09:00 às 18:00" }
  area: string | null; // "Centro, São José dos Campos"
  instagram: string | null; // sem @
  noticeHours: number;
};

const NAMES = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0];

/**
 * Expediente do salão a partir do de cada profissional: abre na primeira que chega e fecha na última que sai.
 * As pausas ficam de fora: com mais de uma pessoa, o salão não para.
 */
export function mergeWeeks(weeks: Day[][]): Day[] {
  return Array.from({ length: 7 }, (_, weekday) => {
    const open = weeks.flatMap((w) => w[weekday] ?? []);
    if (!open.length) return null;
    // "HH:MM" com zero à esquerda: a ordem do texto é a ordem do relógio
    return { opens: open.map((d) => d.opens).sort()[0], closes: open.map((d) => d.closes).sort().at(-1)! };
  });
}

/** Uma linha por sequência de dias seguidos com o mesmo horário, de segunda a domingo; dia fechado não aparece. */
export function hoursLines(week: Day[]): SalonInfo["hours"] {
  const runs: { first: number; last: number; time: string }[] = [];
  let previous: string | null = null;
  for (const weekday of MONDAY_FIRST) {
    const day = week[weekday];
    const time = day ? `${day.opens} às ${day.closes}` : null;
    if (time && time === previous) runs[runs.length - 1].last = weekday;
    else if (time) runs.push({ first: weekday, last: weekday, time });
    previous = time;
  }
  return runs.map(({ first, last, time }) => {
    const days = first === last ? NAMES[first] : `${NAMES[first]} a ${NAMES[last]}`;
    return { days: days[0].toUpperCase() + days.slice(1), time };
  });
}

export function today(week: Day[], now: Date): Pick<SalonInfo, "openToday" | "todayText"> {
  const day = week[weekdayOf(todayStr(now))];
  const openToday = !!day && formatTime(now) < day.closes;
  return { openToday, todayText: openToday ? `Atende hoje até ${day!.closes}` : "Hoje não atende" };
}
