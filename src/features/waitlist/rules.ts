import { weekdayOf } from "@/features/hours/slots";

/** Quanto tempo a cliente fica na lista antes de vencer. */
export const WAITLIST_DAYS = 30;

export type Shift = "manha" | "tarde" | "noite";

/** Turno de um horário HH:MM: manhã antes das 12h, tarde antes das 18h, noite daí em diante. */
export function shiftOf(time: string): Shift {
  if (time < "12:00") return "manha";
  if (time < "18:00") return "tarde";
  return "noite";
}

/**
 * O horário serve para a entrada? Lista vazia de dias ou de turnos = qualquer um.
 * `date` é YYYY-MM-DD (dia da semana do calendário, 0 = domingo) e `time` é HH:MM.
 */
export function fits(entry: { weekdays: number[]; shifts: string[] }, date: string, time: string): boolean {
  const dayOk = entry.weekdays.length === 0 || entry.weekdays.includes(weekdayOf(date));
  const shiftOk = entry.shifts.length === 0 || entry.shifts.includes(shiftOf(time));
  return dayOk && shiftOk;
}

export const SHIFT_LABEL: Record<Shift, string> = { manha: "Manhã", tarde: "Tarde", noite: "Noite" };
const DAY_SHORT = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const SHIFT_PHRASE: Record<Shift, string> = { manha: "de manhã", tarde: "à tarde", noite: "à noite" };

/** Resumo da preferência para a ficha: "qui/sex à tarde"; sem dia nem turno = "qualquer dia e horário". */
export function preferenceText(weekdays: number[], shifts: string[]): string {
  const days = [...weekdays].sort((a, b) => a - b).map((d) => DAY_SHORT[d]).join("/");
  const turns = (["manha", "tarde", "noite"] as const).filter((s) => shifts.includes(s)).map((s) => SHIFT_PHRASE[s]).join(" ou ");
  if (!days && !turns) return "qualquer dia e horário";
  return [days || "qualquer dia", turns].filter(Boolean).join(" ");
}

/** Um horário livre que serve para quem está na lista, com as entradas na ordem da fila (mais antiga primeiro). */
export type WaitlistOpening = {
  slotStart: Date;
  date: string;
  time: string;
  /** Primeiro serviço do conjunto (a entrada pode ter vários: `serviceIds`) */
  serviceId: string;
  serviceIds: string[];
  serviceName: string;
  entries: { id: string; clientId: string; clientName: string; createdAt?: Date }[];
};

const WEEKDAY_NAME = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

const hourText = (time: string) => {
  const [h, m] = time.split(":");
  return `${Number(h)}h${m === "00" ? "" : m}`;
};
/** "10/12" a partir de YYYY-MM-DD. */
const dayMonth = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;

/** "sex 10/12 · 14h" ou "sex 10/12 · 14h30": com a data, para não confundir sextas de semanas diferentes. */
export function openingLabel(date: string, time: string): string {
  return `${DAY_SHORT[weekdayOf(date)]} ${dayMonth(date)} · ${hourText(time)}`;
}

/** Para a frase do convite: "na quinta, 10/12, às 14h", "no sábado, 12/12, às 9h". */
export function openingPhrase(date: string, time: string): string {
  const wd = weekdayOf(date);
  return `${wd % 6 === 0 ? "no" : "na"} ${WEEKDAY_NAME[wd]}, ${dayMonth(date)}, às ${hourText(time)}`;
}

/**
 * Serviço já marcado ao abrir a lista de espera pela ficha: o da última visita dela,
 * se ainda está à venda. Cliente nova ou serviço fora do catálogo = nenhum (a dona escolhe).
 */
export function initialServiceIds(lastServiceId: string | null, bookable: { id: string }[]): string[] {
  return lastServiceId && bookable.some((s) => s.id === lastServiceId) ? [lastServiceId] : [];
}
