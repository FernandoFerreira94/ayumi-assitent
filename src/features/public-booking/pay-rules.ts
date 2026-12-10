import { chargeExpiry } from "@/features/payments/confirm-rules";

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

/** Dá para abrir o link de pagamento para este horário? (24 h ou 2 h antes, mínimo de 30 min: a regra da cobrança) */
export function canPayFor(startsAt: Date, now: Date): boolean {
  return chargeExpiry(startsAt, now) !== null;
}

/** Opções que a tela mostra para o horário escolhido: perto demais, só pagar no atendimento (vazio se o serviço pede sinal). */
export function payChoices(options: PublicPay[], canPay: boolean): PublicPay[] {
  return canPay ? options : options.filter((o) => o === "local");
}
