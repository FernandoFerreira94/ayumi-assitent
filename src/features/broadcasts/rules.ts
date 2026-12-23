// Regras puras da Divulgação (plano Empresa): sem banco, seguras para o navegador.
import { firstName } from "@/lib/names";

/** Texto que o sistema acrescenta a toda promoção; a dona não escreve nem tira. */
export const OPT_OUT_FOOTER = "Para não receber mais novidades, responda SAIR.";
export const PROMO_MAX = 600;
/** Franquia de mensagens do WhatsApp oficial por profissional ativa, por mês (docs/decisoes/individual-x-empresa.md). */
export const QUOTA_PER_PROFESSIONAL = 400;
/** Quantas saem por rodada do worker (5 min): o envio é "aos poucos", nunca em rajada. */
export const BATCH_SIZE = 20;
/** Horário comercial de Brasília (UTC-3 fixo): das 9h às 18h, de segunda a sábado. */
export const SEND_FROM_HOUR = 9;
export const SEND_UNTIL_HOUR = 18;

export type Origin = "owner" | "link";

/** Corpo da promoção validado: sem espaços nas pontas, de 1 a 600 caracteres. null = inválido. */
export function validateBody(raw: string): string | null {
  const body = raw.trim();
  return body.length >= 1 && body.length <= PROMO_MAX ? body : null;
}

/** Mensagem final de uma cliente: `{nome}` vira o primeiro nome (sem nome, some junto com a vírgula) e o rodapé SAIR vai ao fim. */
export function renderPromo(body: string, clientName: string | null | undefined): string {
  const first = firstName(clientName);
  const text = first ? body.replaceAll("{nome}", first) : body.replace(/,?\s*\{nome\}/g, "");
  return `${text.trim()}\n\n${OPT_OUT_FOOTER}`;
}

export type RecipientFacts = {
  phoneE164: string | null;
  anonymizedAt: Date | null;
  optedOutAt: Date | null;
  promoConsentAt: Date | null;
};

export type Exclusion = "anonymized" | "no_phone" | "opted_out" | "no_consent";

/** Por que a cliente não entra na divulgação ("Por que a Ana não aparece?"); null = entra. */
export function exclusionReason(c: RecipientFacts): Exclusion | null {
  if (c.anonymizedAt) return "anonymized";
  if (!c.phoneE164 || c.phoneE164.startsWith("anon:")) return "no_phone";
  if (c.optedOutAt) return "opted_out";
  if (!c.promoConsentAt) return "no_consent";
  return null;
}

export const EXCLUSION_TEXT: Record<Exclusion, string> = {
  anonymized: "Cliente removida.",
  no_phone: "Sem WhatsApp cadastrado.",
  opted_out: "Respondeu SAIR e não recebe mais mensagens.",
  no_consent: "Ainda não autorizou receber novidades.",
};

/** Franquia do mês: 400 por profissional ativa (no mínimo uma). */
export const monthlyQuota = (activeProfessionals: number) => QUOTA_PER_PROFESSIONAL * Math.max(1, activeProfessionals);

export type QuotaView = { limit: number; used: number; remaining: number; count: number; fits: boolean };

/**
 * Confere se `count` clientes cabem no que resta da franquia (a dona vê só contagem, nunca custo).
 * `unitsEach`: quanto cada promoção gasta do saldo.
 */
export function quotaView(limit: number, used: number, count: number, unitsEach = 1): QuotaView {
  const remaining = Math.max(0, limit - used);
  return { limit, used, remaining, count, fits: count * unitsEach <= remaining };
}

/** Dentro do horário comercial de envio (Brasília, seg a sáb, 9h às 18h)? */
export function isSendWindow(now: Date): boolean {
  const local = new Date(now.getTime() - 3 * 3600_000);
  const hour = local.getUTCHours();
  return local.getUTCDay() !== 0 && hour >= SEND_FROM_HOUR && hour < SEND_UNTIL_HOUR;
}
