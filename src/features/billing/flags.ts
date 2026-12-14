type Env = Record<string, string | undefined>;

/** Cobrança só liga com BILLING_ENABLED exatamente "true". */
export function billingEnabled(env: Env = process.env): boolean {
  return env.BILLING_ENABLED === "true";
}

/** Contas em cortesia vêm de BILLING_COURTESY_EMAILS (lista separada por vírgula), sem diferenciar caixa nem espaços. */
export function isCourtesyEmail(email: string, env: Env = process.env): boolean {
  const list = (env.BILLING_COURTESY_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}
