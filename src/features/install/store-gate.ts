import { detectPlatform, isNativeShell } from "./platform";
import { APP_STORE_LIVE, storeFor, type Store } from "./store";

/**
 * Voltas ao formulário (Google, confirmação de e-mail, senha): a pessoa precisa ver o motivo, não a loja.
 * "plano": quem vai pagar faz isso no navegador, onde a assinatura existe.
 */
const FORM_PARAMS = ["error", "confirmado", "esqueci", "plano"];

type Params = Record<string, string | string[] | undefined>;

/**
 * Decide no servidor se a login mostra "Baixe o Bubbly" no lugar do formulário, e de qual loja.
 * O convite de equipe mora num cookie deste navegador, então quem veio dele segue por aqui.
 */
export function storeToOffer(input: { userAgent: string; params: Params; hasInvite: boolean; live?: boolean }): Store | null {
  const { userAgent, params, hasInvite, live } = input;
  if (isNativeShell(userAgent) || hasInvite) return null;
  if (FORM_PARAMS.some((key) => params[key] !== undefined)) return null;
  return storeFor(detectPlatform(userAgent, 0), live);
}

/** Selos no fim da login: o da loja do aparelho; no computador, os das lojas no ar; no app da loja, nenhum. */
export function loginBadges(userAgent: string, live = APP_STORE_LIVE): Store[] {
  if (isNativeShell(userAgent)) return [];
  const platform = detectPlatform(userAgent, 0);
  if (platform === "other") return live ? ["apple", "google"] : ["google"];
  const store = storeFor(platform, live);
  return store ? [store] : [];
}
