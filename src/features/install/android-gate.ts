import { detectPlatform, isNativeShell } from "./platform";

/**
 * Voltas ao formulário (Google, confirmação de e-mail, senha): a pessoa precisa ver o motivo, não a loja.
 * "plano": quem vai pagar faz isso no navegador, onde a assinatura existe.
 */
const FORM_PARAMS = ["error", "confirmado", "esqueci", "plano"];

type Params = Record<string, string | string[] | undefined>;

/**
 * Decide no servidor se a login mostra "Baixe o Bubbly" no lugar do formulário.
 * O convite de equipe mora num cookie deste navegador, então quem veio dele segue por aqui.
 */
export function shouldOfferStore(input: { userAgent: string; params: Params; hasInvite: boolean }): boolean {
  const { userAgent, params, hasInvite } = input;
  if (isNativeShell(userAgent) || detectPlatform(userAgent, 0) !== "android") return false;
  if (hasInvite) return false;
  return !FORM_PARAMS.some((key) => params[key] !== undefined);
}

/** Selo "Disponível no Google Play" no fim da login: computador e Android no navegador; nunca no iPhone nem no app da loja. */
export function showLoginBadge(userAgent: string): boolean {
  return !isNativeShell(userAgent) && detectPlatform(userAgent, 0) !== "ios";
}
