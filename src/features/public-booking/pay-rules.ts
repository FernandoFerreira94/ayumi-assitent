/** Como a cliente paga ao agendar pelo link. */
export type PublicPay = "local" | "deposit" | "full";

/** Quanto tempo o horário fica reservado esperando o pagamento (mínimo do Pix no Mercado Pago). */
export const HOLD_MINUTES = 30;

/**
 * Formas de pagar oferecidas para um serviço. Vazio = o serviço pede sinal e não há como cobrar online ("Chame no WhatsApp").
 * Com "Espera meu ok" a dona decide a cobrança ao aprovar: só "local", mesmo com sinal.
 */
export function payOptions(
  svc: { depositRequired: boolean },
  cfg: { needsOk: boolean; payFull: boolean; payOnline: boolean },
): PublicPay[] {
  if (cfg.needsOk) return ["local"];
  if (!svc.depositRequired) return cfg.payFull && cfg.payOnline ? ["local", "full"] : ["local"];
  if (!cfg.payOnline) return [];
  return cfg.payFull ? ["deposit", "full"] : ["deposit"];
}

/** Valor cobrado agora (centavos). */
export function payAmount(pay: PublicPay, priceCents: number, depositPct: number): number {
  if (pay === "deposit") return Math.round((priceCents * depositPct) / 100);
  return pay === "full" ? priceCents : 0;
}
