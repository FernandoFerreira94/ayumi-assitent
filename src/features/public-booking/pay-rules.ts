import { chargeExpiry } from "@/features/payments/confirm-rules";

/** Como a cliente paga ao agendar pelo link. */
export type PublicPay = "local" | "deposit" | "full";

/** Quanto tempo o horário fica reservado esperando o pagamento (mínimo do Pix no Mercado Pago). */
export const HOLD_MINUTES = 30;

/** Por onde o link recebe: a cobrança do Mercado Pago (confirma sozinha) ou o Pix próprio (com comprovante). */
export type PayWay = "mercadopago" | "pix";

/** Reserva esperando o comprovante do Pix próprio. */
export const PIX_HOLD_MINUTES = 120;
/** Antecedência mínima para pagar por Pix, e quanto antes do horário a reserva acaba no máximo. */
const PIX_MIN_NOTICE = 60;
const PIX_END_BEFORE = 30;

/** Pix gerado no agendamento pelo link; `until` (ISO) é até quando o horário fica guardado. */
export type PixCharge = { code: string; amountCents: number; until: string };

/** Fim da reserva por Pix; null = perto demais do horário para pagar pelo link. */
export function pixHoldUntil(startsAt: Date, now: Date): Date | null {
  if (startsAt.getTime() - now.getTime() < PIX_MIN_NOTICE * 60_000) return null;
  return new Date(Math.min(now.getTime() + PIX_HOLD_MINUTES * 60_000, startsAt.getTime() - PIX_END_BEFORE * 60_000));
}

/** O serviço pede sinal no link? Pela marca dele ou pelo sinal geral, que só vale com meio de receber e valor. */
export function asksDeposit(
  svc: { depositRequired: boolean; priceCents: number },
  cfg: { deposit: boolean; pct: number; way: PayWay | null },
): boolean {
  return svc.depositRequired || (cfg.deposit && cfg.way !== null && payAmount("deposit", svc.priceCents, cfg.pct) > 0);
}

/**
 * Formas de pagar oferecidas para um serviço. Vazio = o serviço pede sinal e não há como cobrar online ("Chame no WhatsApp").
 * Com "Espera meu ok" a dona decide a cobrança ao aprovar: só "local", mesmo com sinal.
 */
export function payOptions(
  svc: { depositRequired: boolean },
  cfg: { needsOk: boolean; payFull: boolean; way: PayWay | null },
): PublicPay[] {
  if (cfg.needsOk) return ["local"];
  if (!svc.depositRequired) return cfg.payFull && cfg.way ? ["local", "full"] : ["local"];
  if (!cfg.way) return [];
  return cfg.payFull ? ["deposit", "full"] : ["deposit"];
}

/** Valor cobrado agora (centavos). */
export function payAmount(pay: PublicPay, priceCents: number, depositPct: number): number {
  if (pay === "deposit") return Math.round((priceCents * depositPct) / 100);
  return pay === "full" ? priceCents : 0;
}

/**
 * Dá para pagar pelo link este horário? Mercado Pago: a regra da cobrança (24 h ou 2 h antes, mínimo de 30 min).
 * Pix próprio: pelo menos 1 h de antecedência.
 */
export function canPayFor(startsAt: Date, now: Date, way: PayWay = "mercadopago"): boolean {
  return (way === "pix" ? pixHoldUntil(startsAt, now) : chargeExpiry(startsAt, now)) !== null;
}

/** Opções que a tela mostra para o horário escolhido: perto demais, só pagar no atendimento (vazio se o serviço pede sinal). */
export function payChoices(options: PublicPay[], canPay: boolean): PublicPay[] {
  return canPay ? options : options.filter((o) => o === "local");
}
