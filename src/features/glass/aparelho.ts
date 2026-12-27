/** Lembra, neste aparelho, que a conta que entrou usa o vidro. Só escolhe o visual das telas sem login (entrar). */
export const GLASS_COOKIE = "bubbly-vidro";

/** Tela sem login em vidro? `LIQUID_GLASS=off` desliga; em `admin` só o aparelho da conta com a chave. */
export function glassOnDevice(cookie: string | undefined, env: Record<string, string | undefined> = process.env): boolean {
  if (env.LIQUID_GLASS === "off") return false;
  return env.LIQUID_GLASS !== "admin" || cookie === "1";
}
