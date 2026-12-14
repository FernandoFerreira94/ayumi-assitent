export const TRIAL_DAYS = 14;
export const TRIAL_WARN_DAYS = 3;
/** 14/01/2027 23:59:59.999 em São Paulo: fim do teste de todas as contas criadas até lá. */
export const LAUNCH_TRIAL_END = new Date("2027-01-15T02:59:59.999Z");

const DAY_MS = 24 * 60 * 60 * 1000;

/** Fim do teste de uma conta nova: 14 dias após o cadastro, nunca antes do corte de lançamento. */
export function trialEndFor(createdAt: Date): Date {
  const end = createdAt.getTime() + TRIAL_DAYS * DAY_MS;
  return new Date(Math.max(end, LAUNCH_TRIAL_END.getTime()));
}

/** Dia civil em São Paulo (`aaaa-mm-dd`) como número de dias desde a época. */
function spDay(d: Date): number {
  const ymd = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
  return Date.parse(`${ymd}T00:00:00Z`) / DAY_MS;
}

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
