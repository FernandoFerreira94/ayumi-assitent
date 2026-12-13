export const READ_ONLY_DAYS = 90;
export const PURGE_WARN_DAYS = 7;

export type AccountPhase = "normal" | "read_only" | "closed";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Os 90 dias de "só consulta" começam no fim do período pago, não no clique de cancelar.
 * Soma em ms (sem fuso): a data de entrada já é o instante exato do fim do período.
 */
export function closureDates(periodEnd: Date): { readOnlyFrom: Date; purgeAt: Date; warnAt: Date } {
  const purgeAt = new Date(periodEnd.getTime() + READ_ONLY_DAYS * DAY_MS);
  return {
    readOnlyFrom: new Date(periodEnd.getTime()),
    purgeAt,
    warnAt: new Date(purgeAt.getTime() - PURGE_WARN_DAYS * DAY_MS),
  };
}

/** `closedAt` vence `readOnlySince`. */
export function accountPhase(t: { readOnlySince: Date | null; closedAt: Date | null }): AccountPhase {
  if (t.closedAt) return "closed";
  if (t.readOnlySince) return "read_only";
  return "normal";
}
