import { addDays, isDateStr } from "@/lib/dates";
import { weekdayOf } from "@/features/hours/slots";

/** Período do dia que a cliente pediu ("de manhã", "à tarde", "à noite"). */
export type Period = "manha" | "tarde" | "noite";

/** O que a cliente disse que prefere para o novo horário. Pelo menos um dos campos vem preenchido. */
export type DatePref = { date: string | null; time: string | null; period: Period | null };

/** Janela de cada período (HH:MM, fim exclusivo), usada para escolher horários perto do pedido. */
export const PERIOD_WINDOW: Record<Period, [string, string]> = {
  manha: ["06:00", "12:00"],
  tarde: ["12:00", "18:00"],
  noite: ["18:00", "23:00"],
};

const plain = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}:/\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

const WEEKDAYS: [RegExp, number][] = [
  [/\bdomingo\b/, 0],
  [/\bseg(unda)?(-feira| feira)?\b/, 1],
  [/\bterca(-feira| feira)?\b/, 2],
  [/\bqua(rta)?(-feira| feira)?\b/, 3],
  [/\bqui(nta)?(-feira| feira)?\b/, 4],
  [/\bsex(ta)?(-feira| feira)?\b/, 5],
  [/\bsab(ado)?\b/, 6],
];

const pad = (n: number) => String(n).padStart(2, "0");

/** Próxima data (a partir de amanhã) que cai no dia da semana pedido. */
function nextWeekday(today: string, wd: number, nextWeek: boolean): string {
  let diff = (wd - weekdayOf(today) + 7) % 7;
  if (diff === 0) diff = 7;
  if (nextWeek && diff < 7) diff += 7;
  return addDays(today, diff);
}

/** "12/12", "12/12/2026", "dia 12": a data no futuro mais próximo (vira o mês/ano quando já passou). */
function explicitDate(t: string, today: string): string | null {
  const [y, m] = today.split("-").map(Number);
  const full = /\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/.exec(t);
  if (full) {
    const d = Number(full[1]);
    const mo = Number(full[2]);
    let yr = full[3] ? Number(full[3].length === 2 ? `20${full[3]}` : full[3]) : y;
    let s = `${yr}-${pad(mo)}-${pad(d)}`;
    if (!full[3] && isDateStr(s) && s < today) s = `${++yr}-${pad(mo)}-${pad(d)}`;
    return isDateStr(s) && Number(s.slice(8)) === d ? s : null;
  }
  const day = /\bdia (\d{1,2})\b/.exec(t);
  if (day) {
    const d = Number(day[1]);
    let s = `${y}-${pad(m)}-${pad(d)}`;
    if (s < today) s = m === 12 ? `${y + 1}-01-${pad(d)}` : `${y}-${pad(m + 1)}-${pad(d)}`;
    return isDateStr(s) && Number(s.slice(8)) === d ? s : null;
  }
  return null;
}

/** "14h", "14:30", "às 3", "3 da tarde": horário em HH:MM (de 6h a 22h), com o período para "às 3 da tarde". */
function explicitTime(t: string, period: Period | null): string | null {
  const m =
    /\b(\d{1,2})(?::(\d{2})| ?h ?(\d{2})?| ?hrs?| ?horas?)\b/.exec(t) ?? /\b(?:as|a partir das|depois das) (\d{1,2})\b/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2] ?? m[3] ?? 0);
  if (min > 59) return null;
  // "às 3" sem "da manhã": no salão, 1 a 7 quase sempre é da tarde
  if (h >= 1 && h <= 7 && period !== "manha") h += 12;
  if (h < 6 || h > 22) return null;
  return `${pad(h)}:${pad(min)}`;
}

/**
 * Lê, sem IA, o dia e/ou horário que a cliente prefere para remarcar ("sexta às 14h", "amanhã de manhã", "dia 12",
 * "12/12 às 15:30"). `today` = hoje no fuso do estabelecimento. null = não achou nada (aí a IA tenta).
 */
export function parseDatePref(raw: string, today: string): DatePref | null {
  const t = plain(raw);
  if (!t) return null;
  const period: Period | null = /\b(de|pela|na|a) manha\b|\bmanha\b/.test(t)
    ? "manha"
    : /\b(a|de|pela|na) tarde\b|\btarde\b/.test(t)
      ? "tarde"
      : /\b(a|de|pela|na) noite\b|\bnoite\b/.test(t)
        ? "noite"
        : null;
  let date: string | null = null;
  if (/\bdepois de amanha\b/.test(t)) date = addDays(today, 2);
  else if (/\bamanha\b/.test(t)) date = addDays(today, 1);
  else if (/\bhoje\b/.test(t)) date = today;
  else date = explicitDate(t, today);
  if (!date) {
    const nextWeek = /\b(semana que vem|proxima semana)\b/.test(t);
    for (const [re, wd] of WEEKDAYS)
      if (re.test(t)) {
        date = nextWeekday(today, wd, nextWeek && !/\b(essa|esta|nessa|nesta)\b/.test(t));
        break;
      }
  }
  // Sem dia, "dd/mm" já foi lido: tira a data antes de procurar o horário ("12/12" não é 12h)
  const time = explicitTime(t.replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g, " ").replace(/\bdia \d{1,2}\b/g, " "), period);
  if (!date && !time && !period) return null;
  return { date, time, period: time ? null : period };
}

/** "sexta, 05/12, às 14:00", "sexta, 05/12, à tarde", "às 14:00": para o aviso à profissional e o card. */
export function formatDatePref(p: DatePref): string {
  const parts: string[] = [];
  if (p.date) {
    const d = new Date(`${p.date}T12:00:00-03:00`);
    const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" })
      .format(d)
      .replace("-feira", "");
    parts.push(`${wd}, ${p.date.slice(8)}/${p.date.slice(5, 7)}`);
  }
  if (p.time) parts.push(`às ${p.time}`);
  else if (p.period) parts.push(p.period === "manha" ? "de manhã" : p.period === "tarde" ? "à tarde" : "à noite");
  return parts.join(p.date && (p.time || p.period) ? ", " : " ");
}
