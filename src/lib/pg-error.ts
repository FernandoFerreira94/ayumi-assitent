/** O erro do Postgres vem embrulhado (Drizzle põe o original em `cause`): anda pela cadeia procurando o código SQLSTATE. */
export function hasPgCode(e: unknown, code: string): boolean {
  for (let c: unknown = e; c && typeof c === "object"; c = (c as { cause?: unknown }).cause) {
    if ((c as { code?: unknown }).code === code) return true;
  }
  return false;
}
