/** Regras puras da confirmação por código do app autenticador (a parte com banco fica em confirm-code.ts). */
export const LOCK_WINDOW_MS = 15 * 60_000;
const MAX_FAILURES = 5;

/** Código de 6 dígitos, aceitando espaços no meio ("123 456"). Qualquer outra coisa = null. */
export function parseTotp(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\s+/g, "");
  return /^\d{6}$/.test(s) ? s : null;
}

/** 5 códigos errados em 15 min travam novas tentativas por 15 min, contados do erro mais recente. */
export function codeLockedUntil(failures: Date[], now: Date): Date | null {
  const recent = failures
    .filter((f) => now.getTime() - f.getTime() < LOCK_WINDOW_MS)
    .sort((a, b) => b.getTime() - a.getTime());
  if (recent.length < MAX_FAILURES) return null;
  const until = new Date(recent[0].getTime() + LOCK_WINDOW_MS);
  return until > now ? until : null;
}
