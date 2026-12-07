// Regras puras do link "complete seu cadastro" (sem banco, seguras para o navegador).
import { z } from "zod";
import { parseBirthday, type Birthday } from "./birthday-rules";

export const PROFILE_LINK_DAYS = 60;
/** Tentativas de salvar por IP por hora. */
export const PROFILE_MAX_TRIES = 10;

/** A mensagem de agendamento leva o link só no 1º agendamento de quem ainda não tem aniversário (e tem WhatsApp). */
export function shouldAskProfile(i: {
  on: boolean;
  hasBirthday: boolean;
  otherAppointments: number;
  hasPhone: boolean;
}): boolean {
  return i.on && !i.hasBirthday && i.otherAppointments === 0 && i.hasPhone;
}

export const profileLine = (url: string) => `Quer receber um mimo no seu aniversário? Complete aqui: ${url}`;

export const isExpired = (expiresAt: Date, now: Date) => expiresAt.getTime() <= now.getTime();

export const hourStart = (d: Date) => new Date(Math.floor(d.getTime() / 3_600_000) * 3_600_000);

const nameSchema = z.string().trim().min(2).max(80).refine((s) => !/\p{Cc}/u.test(s));

export type ProfileInput =
  | { ok: true; name: string; birthday: Birthday }
  | { ok: false; field: "name" | "birthday" };

/** Nome (2 a 80) e aniversário "dd/mm" (obrigatório: é o motivo do link). */
export function parseProfileInput(raw: unknown): ProfileInput {
  const r = (raw ?? {}) as { name?: unknown; birthday?: unknown };
  const name = nameSchema.safeParse(r.name);
  if (!name.success) return { ok: false, field: "name" };
  const b = parseBirthday(typeof r.birthday === "string" ? r.birthday : "");
  if (!b) return { ok: false, field: "birthday" };
  return { ok: true, name: name.data, birthday: b };
}
