export const TRIAL_DAYS = 7;
export const TRIAL_WARN_DAYS = 3;
/** 07/01/2027 23:59:59.999 em São Paulo: fim do teste de todas as contas criadas até lá. */
export const LAUNCH_TRIAL_END = new Date("2027-01-08T02:59:59.999Z");

const DAY_MS = 24 * 60 * 60 * 1000;

/** Fim do teste de uma conta nova: 7 dias após o cadastro, nunca antes do corte de lançamento. */
export function trialEndFor(createdAt: Date): Date {
  const end = createdAt.getTime() + TRIAL_DAYS * DAY_MS;
  return new Date(Math.max(end, LAUNCH_TRIAL_END.getTime()));
}

/** Dia civil em São Paulo (`aaaa-mm-dd`). */
export function spDate(d: Date): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Dia civil em São Paulo como número de dias desde a época. */
const spDay = (d: Date) => Date.parse(`${spDate(d)}T00:00:00Z`) / DAY_MS;

export type TrialInfo = { active: boolean; daysLeft: number; lastDays: boolean; lastDay: boolean };

/** `daysLeft` conta dias de calendário em São Paulo até o dia do fim (no último dia vale 0). */
export function trialInfo(trialEndsAt: Date, now: Date): TrialInfo {
  const active = now.getTime() < trialEndsAt.getTime();
  const daysLeft = Math.max(0, spDay(trialEndsAt) - spDay(now));
  return {
    active,
    daysLeft,
    lastDays: active && daysLeft <= TRIAL_WARN_DAYS,
    lastDay: active && daysLeft === 0,
  };
}

const NOTICE_FROM_HOUR = 9;
const NOTICE_UNTIL_HOUR = 20;

/** Véspera do fim do teste, em horário de mandar WhatsApp (9h às 20h em São Paulo, UTC-3 fixo). */
export function isTrialEveNoticeTime(trialEndsAt: Date, now: Date): boolean {
  const hour = (now.getUTCHours() + 21) % 24;
  return trialInfo(trialEndsAt, now).daysLeft === 1 && hour >= NOTICE_FROM_HOUR && hour < NOTICE_UNTIL_HOUR;
}
