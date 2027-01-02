/** A conversa fica guardada no aparelho, uma chave por conta. Separado do store: sair da conta não carrega a conversa. */
export const CHAVE_CONVERSA = "bubbly-conversa:";

export function apagarConversas() {
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith(CHAVE_CONVERSA))
      .forEach((k) => localStorage.removeItem(k));
  } catch {}
}
