import { and, asc, desc, eq, gt, gte, inArray, isNull, lt, or, type SQL } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { appointments, blocks, clients, messages, ownerNotices, pushSubscriptions } from "@/db/schema";
import { listBirthdays } from "@/features/clients/birthday";
import { listClashes } from "@/features/blocks/core";
import { holidayAskInfo } from "@/features/holidays/core";
import { getHours, getHoursOfEach } from "@/features/hours/core";
import { listProfessionals } from "@/features/team/core";
import { sendToAll, type PushRun } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { noticeScope, type Member } from "@/features/push/recipients";
import { addDays, dayRange, formatTime, todayStr, toInstant } from "@/lib/dates";
import { firstName } from "@/lib/names";
import { holidayOn, holidaysBetween } from "./holidays";
import { dueNotices, isDayOff, LATE_MIN, dayEndMin, toMin, HOLIDAY_OFF_DAYS, inHolidayOffHours, type NoticeKind } from "./plan";
import {
  dayEndText,
  dayEndTitle,
  holidayOffText,
  HOLIDAY_ASK,
  isEmptyDay,
  morningText,
  pickVariant,
  weekFallback,
  type DaySummary,
  type NoticeText,
  type WeekDay,
} from "./texts";
import { bankOf, fillHello, greetingFor, pickAny, recentLimit, type MonthPhrases } from "./phrases";
import { forecastToday, weatherEmoji, weatherLine, type Forecast } from "./weather";
import { mascotTitle } from "@/components/brand/mascots";

export type Salon = {
  name: string;
  ownerName: string | null;
  city: string | null;
  state: string | null;
  latitude: number | null;
  longitude: number | null;
};

export type NoticeDeps = {
  /** Frases aprovadas do mês da data (YYYY-MM-DD), iguais para todos; sem elas valem as fixas */
  phrases?: (date: string) => MonthPhrases | null;
  forecast?: (salon: Salon) => Promise<Forecast | null>;
  /** Mascote de cada pessoa (Meu perfil), para o emoji do título do aviso no celular dela */
  mascots?: Record<string, string>;
  /**
   * Logins do salão (papel e profissional de cada um). Com eles, profissional recebe o resumo da própria agenda e
   * owner/admin o do salão; sem eles, todo aparelho recebe o resumo do salão (como antes da equipe).
   */
  members?: readonly Member[];
};

/** Título do aviso com o emoji do mascote que a pessoa escolheu em Meu perfil (sem reinstalar o app). */
export { mascotTitle };

const localMin = (d: Date) => toMin(formatTime(d));
const weekdayOf = (date: string) => new Date(`${date}T12:00:00-03:00`).getUTCDay();
const LIVE = ["pending_confirmation", "confirmed", "reschedule_requested", "done"] as const;

type DayRow = { id: string; startsAt: Date; endsAt: Date; status: string; clientName: string };

/** Agenda de uma profissional (id) ou do salão todo (null/undefined). */
const ofProfessional = (prof: string | null | undefined): SQL | undefined =>
  prof ? eq(appointments.professionalId, prof) : undefined;

async function dayAppointments(tx: Tx, date: string, prof?: string | null): Promise<DayRow[]> {
  const [from, to] = dayRange(date);
  return tx
    .select({
      id: appointments.id,
      startsAt: appointments.startsAt,
      endsAt: appointments.endsAt,
      status: appointments.status,
      clientName: clients.name,
    })
    .from(appointments)
    .innerJoin(clients, eq(clients.id, appointments.clientId))
    .where(
      and(
        gte(appointments.startsAt, from),
        lt(appointments.startsAt, to),
        inArray(appointments.status, [...LIVE]),
        ofProfessional(prof),
      ),
    )
    .orderBy(asc(appointments.startsAt));
}

/** Um bloqueio cobre todo o expediente do dia (folga avulsa, férias, evento do Google o dia inteiro). */
async function blockedAllDay(
  tx: Tx,
  date: string,
  hours: { opens: string; closes: string } | null,
  prof?: string | null,
): Promise<boolean> {
  if (!hours) return false;
  const open = toInstant(date, hours.opens);
  const close = toInstant(date, hours.closes);
  const rows = await tx
    .select({ startsAt: blocks.startsAt, endsAt: blocks.endsAt })
    .from(blocks)
    // Bloqueio do salão todo (sem profissional) vale para qualquer agenda
    .where(
      and(
        lt(blocks.startsAt, close),
        gt(blocks.endsAt, open),
        isNull(blocks.convertedAt),
        prof ? or(isNull(blocks.professionalId), eq(blocks.professionalId, prof)) : undefined,
      ),
    );
  return rows.some((b) => b.startsAt <= open && b.endsAt >= close);
}

/** Quem pediu para cancelar (última resposta = cancel) entre os que estão aguardando remarcar/cancelar. */
async function cancelAsks(tx: Tx, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await tx
    .select({ appointmentId: messages.appointmentId, intent: messages.intent })
    .from(messages)
    .where(
      and(
        inArray(messages.appointmentId, ids),
        eq(messages.direction, "in"),
        inArray(messages.intent, ["cancel", "reschedule"]),
      ),
    )
    .orderBy(asc(messages.createdAt));
  const last = new Map<string, string>();
  for (const r of rows) if (r.appointmentId && r.intent) last.set(r.appointmentId, r.intent);
  return new Set([...last].filter(([, i]) => i === "cancel").map(([id]) => id));
}

/** Primeiro nome de quem faz aniversário em `today` (sem anonimizadas, sem repetir). */
async function birthdayNames(tx: Tx, today: string): Promise<string[]> {
  const list = await listBirthdays(tx, today, 1);
  return [...new Set(list.map((b) => b.name.trim().split(/\s+/)[0]!))];
}

export async function daySummary(tx: Tx, rows: DayRow[], today: string): Promise<DaySummary | null> {
  const birthdays = await birthdayNames(tx, today);
  if (!rows.length) return birthdays.length ? { names: [], firstTime: "", confirmed: 0, pending: 0, reschedule: 0, cancel: 0, birthdays } : null;
  const asking = rows.filter((r) => r.status === "reschedule_requested").map((r) => r.id);
  const cancel = await cancelAsks(tx, asking);
  return {
    names: rows.map((r) => r.clientName),
    firstTime: formatTime(rows[0]!.startsAt),
    confirmed: rows.filter((r) => r.status === "confirmed" || r.status === "done").length,
    pending: rows.filter((r) => r.status === "pending_confirmation").length,
    reschedule: asking.length - cancel.size,
    cancel: cancel.size,
    birthdays,
  };
}

async function recentVariants(tx: Tx, kind: NoticeKind, limit: number): Promise<number[]> {
  const r = await tx
    .select({ v: ownerNotices.variant })
    .from(ownerNotices)
    .where(eq(ownerNotices.kind, kind))
    .orderBy(desc(ownerNotices.day))
    .limit(limit);
  return r.map((x) => x.v);
}

const shortDay = (date: string) => {
  const d = new Date(`${date}T12:00:00-03:00`);
  const wd = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "short" })
    .format(d)
    .replace(".", "");
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)} ${date.slice(8, 10)}/${date.slice(5, 7)}`;
};

async function weekDays(tx: Tx, monday: string, salon: Salon, prof?: string | null): Promise<WeekDay[]> {
  const week = await getHours(tx, prof ?? undefined);
  const holidays = holidaysBetween(monday, addDays(monday, 6), salon.state, salon.city);
  const days: WeekDay[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const hours = week[weekdayOf(date)] ?? null;
    const rows = await dayAppointments(tx, date, prof);
    const full = rows.length === 0 && (await blockedAllDay(tx, date, hours, prof));
    days.push({
      date,
      label: shortDay(date),
      off: isDayOff({ hours, appts: rows, fullDayBlock: full }),
      count: rows.length,
      holiday: holidays.find((h) => h.date === date)?.name ?? null,
    });
  }
  return days;
}

type Built = NoticeText & { variant: number; detail: string | null; tag: string };

/** Sorteia a frase do banco evitando as que este tipo de aviso usou por último. */
async function pickPhrase(tx: Tx, kind: NoticeKind, bank: readonly string[]) {
  const variant = pickVariant(bank.length, await recentVariants(tx, kind, recentLimit(bank.length)));
  return { variant, line: bank[variant]! };
}

/** "Bom dia, Yumi!": sempre bom dia, mesmo que o envio caia antes do sol nascer. */
const morningHello = (name: string | null, month: MonthPhrases | null) =>
  fillHello(pickAny(bankOf("hello.manha", month)), name);

/** Monta o texto de um aviso; null = nada a dizer. */
async function build(
  tx: Tx,
  kind: NoticeKind,
  now: Date,
  today: string,
  salon: Salon,
  rows: DayRow[],
  deps: NoticeDeps,
  /** Agenda do resumo: id da profissional (aviso só dela) ou null (salão todo) */
  prof: string | null = null,
): Promise<Built | null> {
  // O nome da dona não serve para a saudação da profissional
  const name = prof ? null : firstName(salon.ownerName);
  const month = deps.phrases?.(today) ?? null;
  switch (kind) {
    case "holiday_off":
      return null; // um por feriado: sai de `askHolidaysOff`
    case "morning": {
      const summary = await daySummary(tx, rows, today);
      const { variant, line } = await pickPhrase(tx, kind, bankOf(isEmptyDay(summary) ? "empty" : "opener", month));
      const f = await (deps.forecast ?? defaultForecast)(salon);
      const sky = f ? weatherEmoji(f.code, false) : undefined;
      return { ...withWeather(morningText(line, morningHello(name, month), summary, sky), f), variant, detail: null, tag: kind };
    }
    case "day_end": {
      const week = await getHours(tx, prof ?? undefined);
      const h = week[weekdayOf(today)];
      const live = rows.filter((r) => r.status !== "reschedule_requested");
      const end = dayEndMin({
        hours: h ? { opens: toMin(h.opens), closes: toMin(h.closes) } : null,
        appts: live.map((r) => ({ start: localMin(r.startsAt), end: localMin(r.endsAt) })),
      });
      const late = (end ?? 0) >= LATE_MIN;
      const asking = rows.filter((r) => r.status === "reschedule_requested");
      const [from, to] = dayRange(today);
      const gone = await tx
        .select({ status: appointments.status })
        .from(appointments)
        .where(
          and(
            gte(appointments.startsAt, from),
            lt(appointments.startsAt, to),
            inArray(appointments.status, ["no_show", "cancelled"]),
            ofProfessional(prof),
          ),
        );
      const tomorrow = addDays(today, 1);
      const th = week[weekdayOf(tomorrow)] ?? null;
      const next = (await dayAppointments(tx, tomorrow, prof)).filter((r) => r.status !== "reschedule_requested");
      const off = isDayOff({
        hours: th,
        appts: next,
        fullDayBlock: next.length === 0 && (await blockedAllDay(tx, tomorrow, th, prof)),
      });
      const { variant, line } = await pickPhrase(tx, kind, bankOf(late ? "dayEndLate" : "dayEnd", month));
      const t = dayEndText(
        line,
        dayEndTitle(localMin(now), pickAny(bankOf("hello.noite", month)), name),
        {
          served: live.filter((r) => r.endsAt <= now).length,
          noShow: gone.filter((r) => r.status === "no_show").length,
          cancelled: gone.filter((r) => r.status === "cancelled").length,
          reschedule: asking.length,
        },
        off
          ? { off: true }
          : { off: false, count: next.length, firstTime: next[0] ? formatTime(next[0].startsAt) : null },
      );
      return { ...t, variant, detail: null, tag: kind };
    }
    case "week": {
      const monday = addDays(today, 1);
      const days = await weekDays(tx, monday, salon, prof);
      const { variant, line } = await pickPhrase(tx, kind, bankOf("weekOpener", month));
      // O roteiro de uma profissional não abre o diálogo do salão (texto compartilhado)
      const text = prof ? null : weekFallback(days, line, pickAny(bankOf("weekTip", month)));
      const total = days.reduce((s, d) => s + d.count, 0);
      const hol = days.filter((d) => d.holiday).map((d) => d.holiday);
      const body = [
        total
          ? `${total === 1 ? "1 cliente marcado" : `${total} clientes marcados`} para a semana.`
          : "Semana com a agenda aberta.",
        hol.length ? `Atenção: ${hol.join(", ")}.` : "",
        prof ? "" : "Toque para ver o roteiro.",
      ]
        .filter(Boolean)
        .join(" ");
      return { title: "Seu roteiro da semana 🗓️", body, variant, detail: text, tag: kind };
    }
    case "holiday": {
      const tomorrow = addDays(today, 1);
      const h = holidayOn(tomorrow, salon.state, salon.city);
      if (!h?.greet) return null;
      // O mês é o da data comemorativa: o aviso de 31/12 usa as frases de janeiro
      const msg = greetingFor(tomorrow, h.name, salon.name, deps.phrases?.(tomorrow) ?? null);
      const { variant, line } = await pickPhrase(tx, kind, HOLIDAY_ASK);
      return { title: `Amanhã é ${h.name} 💜`, body: line, variant, detail: msg, tag: kind };
    }
  }
}

async function defaultForecast(salon: Salon) {
  if (salon.latitude == null || salon.longitude == null) return null;
  return forecastToday({ latitude: salon.latitude, longitude: salon.longitude });
}

/** A previsão do dia vai no fim do aviso da manhã e da folga (quando o salão tem cidade). */
const withWeather = (t: NoticeText, f: Forecast | null): NoticeText =>
  f ? { ...t, body: `${t.body}\n${weatherLine(f)}` } : t;

/** Link aberto ao tocar: avisos com texto longo abrem o diálogo por cima da Agenda. */
export const noticeUrl = (id: string, withDetail: boolean) => (withDetail ? `/agenda?aviso=${id}` : "/agenda");

/**
 * Quem recebe cada resumo: os aparelhos agrupados pela agenda que o login enxerga (null = salão todo).
 * Sem `members`, ou aparelho de um login que não está entre eles, recebe o resumo do salão (como antes da equipe).
 * Login da equipe sem agenda para resumir (profissional sem profissional ligada) fica de fora.
 */
function groupBySubscribers(
  subs: { userId: string }[],
  members: readonly Member[] | undefined,
): Map<string | null, Set<string>> {
  const groups = new Map<string | null, Set<string>>();
  for (const { userId } of subs) {
    const member = members?.find((m) => m.userId === userId);
    const scope = member ? noticeScope(member) : { professionalId: null };
    if (!scope) continue;
    const set = groups.get(scope.professionalId) ?? new Set<string>();
    set.add(userId);
    groups.set(scope.professionalId, set);
  }
  return groups;
}

type Run = PushRun & { kinds: NoticeKind[] };

function add(run: Run, kind: NoticeKind, sent: PushRun) {
  run.sent += sent.sent;
  run.removed += sent.removed;
  run.failed += sent.failed;
  run.kinds.push(kind);
}

/**
 * Grava o aviso (uma vez por tipo e dia) e manda para cada grupo de aparelhos. null = já existia.
 * Se ninguém recebeu por falha, apaga para tentar de novo na próxima rodada.
 */
async function deliver(
  tx: Tx,
  tenantId: string,
  push: PushPort,
  notice: { kind: NoticeKind; day: string; text: Built },
  groups: Map<string | null, Set<string>>,
  deps: NoticeDeps,
  textFor: (professionalId: string | null) => Promise<Built | null>,
): Promise<PushRun | null> {
  const { kind, day, text } = notice;
  const [row] = await tx
    .insert(ownerNotices)
    .values({ tenantId, kind, day, variant: text.variant, title: text.title, body: text.body, detail: text.detail })
    .onConflictDoNothing()
    .returning({ id: ownerNotices.id });
  if (!row) return null;
  const total: PushRun = { sent: 0, removed: 0, failed: 0 };
  for (const [prof, userIds] of groups) {
    const mine = await textFor(prof);
    if (!mine) continue; // folga dela, ou aviso só do salão
    const r = await sendToAll(
      tx,
      push,
      (sub) => ({
        title: mascotTitle(mine.title, deps.mascots?.[sub.userId]),
        body: mine.body,
        url: noticeUrl(row.id, kind === "holiday_off" || !!mine.detail),
        tag: mine.tag,
      }),
      userIds,
    );
    total.sent += r.sent;
    total.removed += r.removed;
    total.failed += r.failed;
  }
  if (total.sent === 0 && total.failed > 0) await tx.delete(ownerNotices).where(eq(ownerNotices.id, row.id));
  return total;
}

/**
 * Folgas de feriado dos próximos 7 dias, ainda fechadas e num dia em que alguém atenderia: é o que merece a
 * pergunta "manter ou abrir?".
 */
export async function pendingHolidays(tx: Tx, now: Date): Promise<{ date: string; name: string; clients: number }[]> {
  const today = todayStr(now);
  const rows = await tx
    .select({ date: blocks.externalUid, name: blocks.reason })
    .from(blocks)
    .where(
      and(
        eq(blocks.source, "holiday"),
        isNull(blocks.convertedAt),
        gte(blocks.startsAt, dayRange(addDays(today, 1))[0]),
        lt(blocks.startsAt, dayRange(addDays(today, HOLIDAY_OFF_DAYS + 1))[0]),
      ),
    )
    .orderBy(asc(blocks.startsAt));
  if (!rows.length) return [];
  const pros = (await listProfessionals(tx)).filter((p) => p.active).map((p) => p.id);
  const weeks = pros.length ? await getHoursOfEach(tx, pros) : [await getHours(tx)];
  const out: { date: string; name: string; clients: number }[] = [];
  for (const r of rows) {
    const date = r.date!;
    if (!weeks.some((w) => w[weekdayOf(date)])) continue;
    const clients = (await listClashes(tx, { date, endDate: date }, null, now)).length;
    out.push({ date, name: r.name ?? "Feriado", clients });
  }
  return out;
}

/** A pergunta é só de quem decide pelo estabelecimento: dona e gerente (ou todos, sem lista de logins). */
async function askHolidaysOff(
  tx: Tx,
  tenantId: string,
  push: PushPort,
  now: Date,
  subs: { userId: string }[],
  deps: NoticeDeps,
  run: Run,
) {
  if (!inHolidayOffHours(localMin(now))) return;
  const decides = subs.filter((s) => {
    const m = deps.members?.find((x) => x.userId === s.userId);
    return !m || m.role === "owner" || m.role === "admin";
  });
  const groups = new Map<string | null, Set<string>>(
    decides.length ? [[null, new Set(decides.map((s) => s.userId))]] : [],
  );
  for (const h of await pendingHolidays(tx, now)) {
    const text: Built = { ...holidayOffText(h), variant: 0, detail: null, tag: `holiday-off-${h.date}` };
    const sent = await deliver(tx, tenantId, push, { kind: "holiday_off", day: h.date, text }, groups, deps, async () => text);
    if (sent) add(run, "holiday_off", sent);
  }
}

/**
 * O que está na hora para este estúdio agora (a transação já está no estúdio).
 *
 * O horário e o registro do aviso (uma linha por tipo e dia) seguem o salão; o que muda por pessoa é o conteúdo:
 * owner/admin recebem o resumo do salão, cada profissional o da própria agenda (D5), e só se ela trabalha no dia.
 * Datas comemorativas (mensagem para as clientes do salão) vão só para owner/admin.
 */
export async function runTenantNotices(
  tx: Tx,
  tenantId: string,
  push: PushPort,
  now: Date,
  salon: Salon,
  deps: NoticeDeps,
): Promise<PushRun & { kinds: NoticeKind[] }> {
  const run: Run = { sent: 0, removed: 0, failed: 0, kinds: [] };
  const subs = await tx.select({ userId: pushSubscriptions.userId }).from(pushSubscriptions);
  const groups = groupBySubscribers(subs, deps.members);
  // Antes do atalho abaixo: o aviso de feriado fica no sino mesmo sem nenhum aparelho
  await askHolidaysOff(tx, tenantId, push, now, subs, deps, run);
  if (!subs.length) return run; // ninguém com aviso ligado

  const today = todayStr(now);
  const week = await getHours(tx);
  const h = week[weekdayOf(today)] ?? null;
  const rows = await dayAppointments(tx, today);
  const live = rows.filter((r) => r.status !== "reschedule_requested");
  const tomorrowHoliday = holidayOn(addDays(today, 1), salon.state, salon.city);
  const due = dueNotices({
    nowMin: localMin(now),
    weekday: weekdayOf(today),
    hours: h ? { opens: toMin(h.opens), closes: toMin(h.closes) } : null,
    appts: live.map((r) => ({ start: localMin(r.startsAt), end: localMin(r.endsAt) })),
    fullDayBlock: rows.length === 0 && (await blockedAllDay(tx, today, h)),
    greetTomorrow: !!tomorrowHoliday?.greet,
  });

  for (const { kind, tomorrow } of due) {
    const day = tomorrow ? addDays(today, 1) : today;
    const [exists] = await tx
      .select({ id: ownerNotices.id })
      .from(ownerNotices)
      .where(and(eq(ownerNotices.kind, kind), eq(ownerNotices.day, day)))
      .limit(1);
    if (exists) continue;
    const text = await build(tx, kind, now, today, salon, rows, deps);
    if (!text) continue;
    const sent = await deliver(tx, tenantId, push, { kind, day, text }, groups, deps, (prof) =>
      prof === null ? Promise.resolve(text) : buildForProfessional(tx, kind, now, today, salon, deps, prof),
    );
    if (sent) add(run, kind, sent);
  }
  return run;
}

/** O aviso com a agenda de uma profissional; null se ela folga no dia ou se o aviso é só do salão. */
async function buildForProfessional(
  tx: Tx,
  kind: NoticeKind,
  now: Date,
  today: string,
  salon: Salon,
  deps: NoticeDeps,
  prof: string,
): Promise<Built | null> {
  if (kind === "holiday") return null;
  const mine = await dayAppointments(tx, today, prof);
  if (kind !== "week") {
    const hours = (await getHours(tx, prof))[weekdayOf(today)] ?? null;
    const full = mine.length === 0 && (await blockedAllDay(tx, today, hours, prof));
    if (isDayOff({ hours, appts: mine, fullDayBlock: full })) return null;
  }
  return build(tx, kind, now, today, salon, mine, deps, prof);
}

/**
 * Aviso de teste (botão em Ajustes): o mesmo resumo de hoje que sairia de manhã, com os dados reais (dia sem
 * clientes mostra a agenda livre). Não fica registrado.
 */
export async function testNotice(tx: Tx, now: Date, salon: Salon, deps: Pick<NoticeDeps, "forecast"> = {}) {
  const today = todayStr(now);
  const rows = await dayAppointments(tx, today);
  const f = await (deps.forecast ?? defaultForecast)(salon);
  const summary = await daySummary(tx, rows, today);
  const line = pickAny(bankOf(isEmptyDay(summary) ? "empty" : "opener", null));
  const sky = f ? weatherEmoji(f.code, false) : undefined;
  return withWeather(morningText(line, morningHello(firstName(salon.ownerName), null), summary, sky), f);
}

export async function loadNotice(tx: Tx, id: string) {
  const [r] = await tx
    .select({
      kind: ownerNotices.kind,
      title: ownerNotices.title,
      body: ownerNotices.body,
      detail: ownerNotices.detail,
      day: ownerNotices.day,
    })
    .from(ownerNotices)
    .where(eq(ownerNotices.id, id))
    .limit(1);
  if (!r) return null;
  const { day, ...notice } = r;
  return { ...notice, holiday: r.kind === "holiday_off" ? await holidayAskInfo(tx, day) : null };
}
