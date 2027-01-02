import ERRORS from "../../messages/pt-BR/erros.json";

/** Catálogo único de erros: código → texto. Os textos moram em messages/<idioma>/erros.json. */
export const ERROR_MESSAGES: Readonly<typeof ERRORS> = ERRORS;

export type ErrorCode = keyof typeof ERROR_MESSAGES;

export type ActionResult<T = void> =
  | { ok: true; data: T }
  /** `reservedId`: com SLOT_RESERVED, a reserva que a dona pode cancelar para usar o horário. */
  | { ok: false; code: ErrorCode; field?: string; reservedId?: string };

export const ok = <T = void>(data?: T): ActionResult<T> => ({ ok: true, data: data as T });
export const fail = (code: ErrorCode, field?: string): ActionResult<never> => ({ ok: false, code, field });

/** Horário preso só por uma reserva: a tela pergunta se mantém ou cancela e repete com `replace`. */
export const failReserved = (reservedId: string, field = "time"): ActionResult<never> => ({
  ok: false,
  code: "SLOT_RESERVED",
  field,
  reservedId,
});

export const messageFor = (code: ErrorCode | undefined): string =>
  ERROR_MESSAGES[code ?? "UNKNOWN"] ?? ERROR_MESSAGES.UNKNOWN;
