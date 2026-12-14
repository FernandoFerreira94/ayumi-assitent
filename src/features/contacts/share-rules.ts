/** Regras puras do compartilhamento de contatos (tela e servidor). */
export type ShareStatus = "none" | "requested" | "shared" | "declined" | "stopped";

/** A dona pede de novo só depois disto. */
export const REQUEST_EVERY_DAYS = 7;

export const canRequest = (lastRequestedAt: Date | null, now: Date): boolean =>
  !lastRequestedAt || now.getTime() - lastRequestedAt.getTime() >= REQUEST_EVERY_DAYS * 86_400_000;
