/** Tolerância para o horário "agora" já ter passado alguns segundos entre abrir a lista e tocar. */
export const PAST_MOVE_GRACE_MS = 2 * 60_000;

/**
 * Mover para o passado só vale para quem já passou (corrigir o que aconteceu) ou para o Desfazer recente
 * (tolerância de 2 min). Atendimento ainda no futuro não vai para um horário que já venceu.
 */
export function isPastMove(currentStart: Date, newStart: Date, now: Date = new Date()): boolean {
  return newStart.getTime() < now.getTime() - PAST_MOVE_GRACE_MS && currentStart.getTime() > now.getTime();
}
