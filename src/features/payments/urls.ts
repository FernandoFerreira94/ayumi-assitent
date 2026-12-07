/** Endereços públicos do app usados com o Mercado Pago (mesma base do Better Auth). */
export type MpFlash = "ok" | "erro" | "cancelado";
export const isMpFlash = (v: unknown): v is MpFlash => v === "ok" || v === "erro" || v === "cancelado";

const base = () => (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");

export const mpRedirectUri = () => (base() ? `${base()}/api/payments/mercadopago/callback` : null);
export const settingsUrl = (mp: MpFlash) => `${base()}/pagamentos?aba=configurar&mp=${mp}`;
export const payLinkUrl = (token: string) => `${base()}/p/${token}`;
