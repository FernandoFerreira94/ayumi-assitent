/** Lembra, neste aparelho, que a conta que entrou usa o vidro. Só escolhe o visual das telas sem login (entrar). */
export const GLASS_COOKIE = "bubbly-vidro";

/** Tela sem login em vidro? `LIQUID_GLASS=off` desliga e `all` abre para todos, como em `glassEnabled`. */
export function glassOnDevice(cookie: string | undefined, env: Record<string, string | undefined> = process.env): boolean {
  if (env.LIQUID_GLASS === "off") return false;
  return env.LIQUID_GLASS === "all" || cookie === "1";
}
