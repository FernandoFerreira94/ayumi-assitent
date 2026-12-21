// Regras puras do vínculo WhatsApp ↔ conta para o suporte da Bolha (sem banco).
import { createHmac, randomInt } from "node:crypto";
import { normalize } from "./commands";

/** O código gerado no app vale por 10 minutos e uma vez só. */
export const LINK_CODE_MINUTES = 10;
/** O número fica ligado à conta por 90 dias (mesma guarda das conversas); depois pede código de novo. */
export const LINK_DAYS = 90;
/** Tentativas erradas por telefone numa hora antes de travar (força bruta). */
export const LINK_MAX_FAILS = 5;
/** Códigos que uma conta pode gerar por hora. */
export const LINK_MAX_CODES_PER_HOUR = 5;

/** Código de 6 dígitos (com zeros à esquerda), de fonte criptográfica. */
export const newLinkCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

/**
 * Hash do código com segredo do servidor (HMAC): quem lê o banco não reverte 1 milhão de combinações sem o segredo.
 * Sem segredo, lança: melhor não vincular do que guardar código adivinhável.
 */
export function hashLinkCode(code: string, env: Record<string, string | undefined> = process.env): string {
  const secret = env.BETTER_AUTH_SECRET;
  if (!secret) throw new Error("bolha_link_no_secret");
  return createHmac("sha256", secret).update(`bolha-link:${code}`).digest("hex");
}

/**
 * Código de vínculo na mensagem: os 6 dígitos sozinhos ("123 456" vale) ou depois de "vincular" / "código".
 * Menu (1 a 2 dígitos) e telefone (mais dígitos) não casam.
 */
export function parseLinkCode(text: string): string | null {
  const t = normalize(text);
  const m = /^(?:(?:vincular|codigo|cod)\s*:?\s*)?(\d{3})\s?(\d{3})$/.exec(t);
  return m ? `${m[1]}${m[2]}` : null;
}

/** "desvincular" / "sair da conta": tira o vínculo do número. */
export function isUnlink(text: string): boolean {
  return /^(desvincular|desvincula|sair da conta)$/.test(normalize(text));
}

export type LinkRedeem =
  | { status: "linked"; tenantName: string }
  | { status: "wrong" | "expired" | "locked" };

/** Trava por telefone: conta só as falhas da última hora. */
export function isLocked(fails: number, since: Date | null, now: Date): boolean {
  if (!since || now.getTime() - since.getTime() >= 3_600_000) return false;
  return fails >= LINK_MAX_FAILS;
}

/** Final do telefone para mostrar no app sem expor o número inteiro (LGPD). */
export function maskPhone(phone: string): string {
  const d = phone.replace(/\D/g, "");
  return d.length >= 4 ? `•••• ${d.slice(-4)}` : "••••";
}
