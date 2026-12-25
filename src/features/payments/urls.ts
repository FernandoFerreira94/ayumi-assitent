/** Endereços públicos do app usados com o Mercado Pago (mesma base do Better Auth). */
export type MpFlash = "ok" | "erro" | "cancelado";
export const isMpFlash = (v: unknown): v is MpFlash => v === "ok" || v === "erro" || v === "cancelado";

const base = () => (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");

export const mpRedirectUri = () => (base() ? `${base()}/api/payments/mercadopago/callback` : null);
/** De onde a pessoa saiu para conectar: "link" = Agendamento online; qualquer outra coisa = Pagamentos. */
export const settingsUrl = (mp: MpFlash, from?: string) =>
  from === "link" ? `${base()}/ajustes/agendamento?mp=${mp}` : `${base()}/pagamentos?aba=configurar&mp=${mp}`;
export const payLinkUrl = (token: string) => `${base()}/p/${token}`;
