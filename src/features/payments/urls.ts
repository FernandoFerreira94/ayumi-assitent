/** Endereços públicos do app usados com o Mercado Pago (mesma base do Better Auth). */
const base = () => (process.env.BETTER_AUTH_URL ?? "").replace(/\/$/, "");

export const mpRedirectUri = () => (base() ? `${base()}/api/payments/mercadopago/callback` : null);
export const settingsUrl = (mp: "ok" | "erro") => `${base()}/pagamentos?aba=configurar&mp=${mp}`;
export const payLinkUrl = (token: string) => `${base()}/p/${token}`;
