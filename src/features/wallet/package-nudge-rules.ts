// Regra pura do aviso automático do saldo do pacote (sem banco): segura para testes e para o navegador.
import { addDays } from "@/lib/dates";

export const NUDGE_EXPIRING_DAYS = 15;
export const NUDGE_IDLE_DAYS = 30;
/** Intervalo mínimo entre dois avisos do mesmo pacote. */
export const NUDGE_GAP_DAYS = 30;

export type NudgeKind = "idle" | "expiring";

/**
 * Qual aviso o pacote merece hoje (datas YYYY-MM-DD, fuso do estúdio). `null` quando não sobra sessão, venceu,
 * ou já houve aviso há menos de 30 dias. Vencendo em 15 dias ou menos vale mais que "parado".
 */
export function nudgeKind(
  p: { left: number; lastUseOn: string | null; soldOn: string; expiresOn: string | null; lastNudgeOn: string | null },
  today: string,
): NudgeKind | null {
  if (p.left <= 0) return null;
  if (p.expiresOn && p.expiresOn < today) return null;
  // addDays(x, 30) <= today  ⇔  passaram 30 dias ou mais desde x
  if (p.lastNudgeOn && addDays(p.lastNudgeOn, NUDGE_GAP_DAYS) > today) return null;
  if (p.expiresOn && p.expiresOn <= addDays(today, NUDGE_EXPIRING_DAYS)) return "expiring";
  if (addDays(p.lastUseOn ?? p.soldOn, NUDGE_IDLE_DAYS) <= today) return "idle";
  return null;
}
