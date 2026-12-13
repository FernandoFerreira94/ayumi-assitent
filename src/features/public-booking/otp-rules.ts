// Regras puras do código de confirmação do agendamento online (sem banco).
import { createHash, randomInt } from "node:crypto";

export const CODE_MINUTES = 10;
export const CODE_MAX_TRIES = 5;
export const MAX_CODES_PER_PHONE_HOUR = 3;
export const MAX_CODES_PER_IP_HOUR = 10;
/** Quanto tempo o ticket (prova de que o telefone é da pessoa) vale para criar o agendamento. */
export const TICKET_MINUTES = 15;

export const sha256 = (v: string) => createHash("sha256").update(v).digest("hex");

/** Código de 6 dígitos (com zeros à esquerda), sorteado com fonte criptográfica. */
export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, "0");

/** Hash do código; estabelecimento e telefone entram no sal para o mesmo código não repetir hash entre eles. */
export const hashCode = (tenantId: string, phoneE164: string, code: string) => sha256(`code:${tenantId}:${phoneE164}:${code}`);

/** Hash do ticket: a Task 8 usa o mesmo para achar o código que o liberou. */
export const hashTicket = (ticket: string) => sha256(`ticket:${ticket}`);

export const hourStart = (d: Date) => new Date(Math.floor(d.getTime() / 3_600_000) * 3_600_000);

export type CodeState = { expiresAt: Date; tries: number };
export type CodeCheck = { outcome: "ok" | "expired" | "locked" | "wrong"; invalidate: boolean };

/**
 * Decide o que fazer com uma tentativa. `matches` já vem da comparação em tempo constante.
 * Vencido ou com 5 tentativas gastas: nem o código certo vale. A 5ª tentativa errada invalida o código.
 */
export function checkCode(state: CodeState, now: Date, matches: boolean): CodeCheck {
  if (state.expiresAt.getTime() <= now.getTime()) return { outcome: "expired", invalidate: false };
  if (state.tries >= CODE_MAX_TRIES) return { outcome: "locked", invalidate: false };
  if (matches) return { outcome: "ok", invalidate: false };
  return { outcome: "wrong", invalidate: state.tries + 1 >= CODE_MAX_TRIES };
}
