import { isQuietHour, nextSendable } from "@/features/reminders/quiet";

/** Quanto a mudança espera antes de tocar, para o "desfazer" chegar primeiro. */
export const UNDO_SETTLE_MS = 20_000;

/** O silêncio acaba às 6h; horário antes das 9h dessa manhã não pode esperar até lá. */
const EARLY_MARGIN_MS = 3 * 3600_000;

export function mayRingNow(now: Date, starts: readonly Date[]): boolean {
  if (!isQuietHour(now)) return true;
  const limit = nextSendable(now).getTime() + EARLY_MARGIN_MS;
  return starts.some((start) => start.getTime() < limit);
}
