import { formatTime, todayStr } from "@/lib/dates";
import { isReserved } from "./reservation";

type AskedInput = {
  status: string;
  startsAt: Date;
  prefDate: string | null;
  prefTime: string | null;
  cancelAskedAt: Date | null;
  depositRequestedCents: number | null;
  paidCents: number;
};

/**
 * O horário novo é o dia e a hora que a cliente pediu: ela já escolheu, então vale como confirmado e ninguém pergunta
 * de novo. Só o dia, ou só o período, não basta. Com sinal em aberto continua reserva até o pagamento.
 */
export function acceptsAsked(a: AskedInput, newStart: Date, now: Date = new Date()): boolean {
  if (a.status !== "reschedule_requested" || a.cancelAskedAt) return false;
  if (a.prefDate !== todayStr(newStart) || a.prefTime !== formatTime(newStart)) return false;
  return !isReserved({ ...a, status: "pending_confirmation", startsAt: newStart }, now);
}

/** Tolerância para o horário "agora" já ter passado alguns segundos entre abrir a lista e tocar. */
export const PAST_MOVE_GRACE_MS = 2 * 60_000;

/**
 * Mover para o passado só vale para quem já passou (corrigir o que aconteceu) ou para o Desfazer recente
 * (tolerância de 2 min). Atendimento ainda no futuro não vai para um horário que já venceu.
 */
export function isPastMove(currentStart: Date, newStart: Date, now: Date = new Date()): boolean {
  return newStart.getTime() < now.getTime() - PAST_MOVE_GRACE_MS && currentStart.getTime() > now.getTime();
}
