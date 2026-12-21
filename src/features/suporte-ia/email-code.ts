import { createHash, randomInt } from "node:crypto";
import { phoneKey } from "./identify";

/** Regras do vínculo por e-mail: 6 dígitos, vale 10 min, no máximo 5 tentativas por código. */
export const CODE_TTL_MS = 10 * 60_000;
export const CODE_MAX_ATTEMPTS = 5;

export type CodeRow = { email: string; codeHash: string; expiresAt: Date; attempts: number };

/** Um código vivo por número (chave = `phoneKey`). `put` substitui o anterior, com as tentativas informadas. */
export type CodeStore = {
  get(key: string): Promise<CodeRow | null>;
  put(key: string, row: CodeRow): Promise<void>;
  /** Soma uma tentativa de forma atômica e devolve o total novo (0 se não há código). */
  addAttempt(key: string): Promise<number>;
  remove(key: string): Promise<void>;
};

export type EmailCodeDeps = {
  findTenantByEmail(email: string): Promise<string | null>;
  sendEmail(to: string, code: string): Promise<boolean>;
  /** Grava o estúdio no contato e marca `verified_email_at`. */
  linkContact(phone: string, tenantId: string): Promise<void>;
  codes: CodeStore;
  now(): Date;
  random(): string;
};

export type ConfirmResult = { status: "ok"; tenantId: string } | { status: "errado" | "vencido" | "bloqueado" };

/** O número entra no hash para que o mesmo código em dois números não gere o mesmo valor guardado. */
export function hashCode(phone: string, code: string): string {
  return createHash("sha256").update(`${phoneKey(phone)}:${code}`).digest("hex");
}

export const randomCode = (): string => String(randomInt(0, 1_000_000)).padStart(6, "0");

const normalizeEmail = (email: string) => email.trim().toLowerCase();

/**
 * Pede o vínculo de um número desconhecido a uma conta. E-mail sem conta não recebe nada;
 * quem conversa (o agente) responde igual nos dois casos, para não revelar se o e-mail existe.
 */
export async function startEmailLink(
  phone: string,
  email: string,
  deps: EmailCodeDeps,
): Promise<"enviado" | "email_nao_encontrado"> {
  const to = normalizeEmail(email);
  const tenantId = await deps.findTenantByEmail(to);
  if (!tenantId) return "email_nao_encontrado";
  const key = phoneKey(phone);
  const now = deps.now().getTime();
  // Pedir de novo não zera as tentativas enquanto o código anterior vive: senão cada pedido daria mais 5 chutes.
  // Bloqueado fica bloqueado até vencer, sem e-mail novo (resposta igual, para não revelar nada).
  const prev = await deps.codes.get(key);
  const attempts = prev && prev.expiresAt.getTime() > now ? prev.attempts : 0;
  if (attempts >= CODE_MAX_ATTEMPTS) return "enviado";
  const code = deps.random();
  await deps.codes.put(key, {
    email: to,
    codeHash: hashCode(phone, code),
    expiresAt: new Date(now + CODE_TTL_MS),
    attempts,
  });
  await deps.sendEmail(to, code);
  return "enviado";
}

/**
 * Toda tentativa conta antes de comparar (inclusive a certa), com incremento atômico:
 * duas respostas ao mesmo tempo não furam o limite. A 6ª é bloqueada mesmo com o código certo.
 */
export async function confirmEmailCode(phone: string, code: string, deps: EmailCodeDeps): Promise<ConfirmResult> {
  const key = phoneKey(phone);
  const row = await deps.codes.get(key);
  if (!row) return { status: "vencido" };
  const attempts = await deps.codes.addAttempt(key);
  if (attempts > CODE_MAX_ATTEMPTS) return { status: "bloqueado" };
  if (row.expiresAt.getTime() <= deps.now().getTime()) return { status: "vencido" };
  if (hashCode(phone, code.replace(/\s/g, "")) !== row.codeHash) return { status: "errado" };
  await deps.codes.remove(key);
  // Confere de novo: a conta pode ter mudado de e-mail entre o pedido e a confirmação.
  const tenantId = await deps.findTenantByEmail(row.email);
  if (!tenantId) return { status: "vencido" };
  await deps.linkContact(phone, tenantId);
  return { status: "ok", tenantId };
}
