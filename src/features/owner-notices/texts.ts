/**
 * Textos dos avisos do dia no celular da profissional: montam os dados em volta da frase já sorteada do banco
 * (`phrases.ts`; `pickVariant` evita as últimas). Nada de valores em dinheiro: só gente atendida e carinho.
 */
import { fillHello } from "./phrases";
import { NIGHT_MIN } from "./plan";

export type NoticeText = { title: string; body: string };

/** Índice do banco que não está entre os últimos usados; se todos já saíram, só evita repetir o último. */
export function pickVariant(size: number, recent: number[], rand: () => number = Math.random): number {
  const fresh = Array.from({ length: size }, (_, i) => i).filter((i) => !recent.includes(i));
  const pool = fresh.length ? fresh : Array.from({ length: size }, (_, i) => i).filter((i) => i !== recent[0]);
  return pool[Math.floor(rand() * pool.length)] ?? 0;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/* ----------------------------------------------------- resumo da manhã */

export type DaySummary = {
  names: string[];
  firstTime: string;
  confirmed: number;
  pending: number;
  reschedule: number;
  cancel: number;
  /** Primeiros nomes de quem faz aniversário hoje (vazio = ninguém) */
  birthdays: string[];
};

/** Dia sem cliente marcado (mesmo que haja aniversariante): usa o banco de frases de agenda livre. */
export const isEmptyDay = (s: DaySummary | null): boolean => !s || s.names.length === 0;

/** "Hoje é aniversário de Ana e Bia 🎂" */
export function birthdayLine(names: string[]): string {
  const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0]!;
  return `Hoje é aniversário de ${list} 🎂`;
}

/** `line` é a frase de abertura, ou a de agenda livre quando o dia está vazio (`isEmptyDay`). */
export function morningText(line: string, hello: string, s: DaySummary | null, sky = "☀️"): NoticeText {
  const title = `${hello} ${sky}`;
  if (!s || s.names.length === 0) {
    return { title, body: s?.birthdays.length ? `${line} ${birthdayLine(s.birthdays)}` : line };
  }
  const total = s.names.length;
  const status: string[] = [];
  if (s.confirmed) status.push(plural(s.confirmed, "confirmada", "confirmadas"));
  if (s.pending) status.push(plural(s.pending, "pendente", "pendentes"));
  const parts = [
    line,
    `${total === 1 ? "1 cliente" : `${total} clientes`}, a primeira às ${s.firstTime}${status.length ? `: ${status.join(" e ")}` : ""}.`,
  ];
  if (s.reschedule) parts.push(`${plural(s.reschedule, "pedido", "pedidos")} para remarcar em aberto.`);
  if (s.cancel) parts.push(`${plural(s.cancel, "pedido", "pedidos")} para cancelar em aberto.`);
  if (s.birthdays.length) parts.push(`${birthdayLine(s.birthdays)}.`);
  return { title, body: parts.join(" ") };
}

/* ------------------------------------------------- fim do expediente */

/** O que aconteceu hoje: atendidas, faltas, cancelamentos e pedidos para remarcar ainda em aberto. */
export type DayEndToday = { served: number; noShow: number; cancelled: number; reschedule: number };
/** Amanhã: folga, ou quantas clientes e o primeiro horário (0 = agenda livre). */
export type DayEndTomorrow = { off: true } | { off: false; count: number; firstTime: string | null };

/** Título do fim do expediente: dá boa noite só quando já é noite na hora do envio. */
export const dayEndTitle = (nowMin: number, hello: string, name: string | null): string =>
  nowMin >= NIGHT_MIN ? `${fillHello(hello, name)} 🌙` : "Fim do expediente ✨";

export function dayEndText(line: string, title: string, today: DayEndToday, tomorrow: DayEndTomorrow): NoticeText {
  const done = [
    today.served ? plural(today.served, "cliente atendido", "clientes atendidos") : "nenhum cliente atendido",
  ];
  if (today.noShow) done.push(plural(today.noShow, "falta", "faltas"));
  if (today.cancelled) done.push(plural(today.cancelled, "cancelamento", "cancelamentos"));
  if (today.reschedule) done.push(plural(today.reschedule, "pedido para remarcar", "pedidos para remarcar"));
  const last = done.pop()!;
  const todayLine = `Hoje: ${done.length ? `${done.join(", ")} e ${last}` : last}.`;
  const tomorrowLine = tomorrow.off
    ? "Amanhã: folga."
    : tomorrow.count
      ? `Amanhã: ${plural(tomorrow.count, "cliente", "clientes")}, a primeira às ${tomorrow.firstTime}.`
      : "Amanhã: agenda livre por enquanto.";
  return { title, body: `${todayLine}\n${tomorrowLine}\n${line}` };
}

/* --------------------------------------------- roteiro da semana (sem IA) */

export type WeekDay = { date: string; label: string; off: boolean; count: number; holiday: string | null };

export function weekFallback(days: WeekDay[], opener: string, tip: string): string {
  const total = days.reduce((s, d) => s + d.count, 0);
  const lines = days.map((d) => {
    const what = d.off ? "folga" : d.count ? plural(d.count, "cliente", "clientes") : "agenda livre";
    return `${d.label}: ${what}${d.holiday ? ` · ${d.holiday}` : ""}`;
  });
  // Semana vazia tem frase própria: a abertura do mês pode falar de casa cheia
  const intro =
    total === 0
      ? "Semana nova e agenda aberta. Bom momento para divulgar suas vagas."
      : `${opener} ${plural(total, "cliente marcado", "clientes marcados")} até agora.`;
  return [intro, "", ...lines, "", tip].join("\n");
}

/* --------------------------------------------- datas comemorativas */

export const HOLIDAY_ASK = [
  "Quer mandar um carinho aos seus clientes? Deixei uma mensagem pronta, é só tocar.",
  "Que tal desejar um dia especial aos seus clientes? Toque para ver a mensagem que preparei.",
  "Boa chance para lembrar dos seus clientes com carinho. Toque para ver uma sugestão de mensagem.",
];

const WEEKDAY_NAMES = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];

/** "Sexta, 19/03": como o aviso e a pergunta falam o dia do feriado. */
export const holidayDay = (date: string) =>
  `${WEEKDAY_NAMES[new Date(`${date}T12:00:00-03:00`).getUTCDay()]}, ${date.slice(8)}/${date.slice(5, 7)}`;

export function holidayOffText(h: { date: string; name: string; clients: number }): NoticeText {
  const booked =
    h.clients === 0 ? "" : ` ${plural(h.clients, "cliente já marcado", "clientes já marcados")} nesse dia.`;
  return {
    title: `${holidayDay(h.date)}, é feriado`,
    body: `${h.name} está como folga. Manter assim ou abrir para atendimento?${booked}`,
  };
}
