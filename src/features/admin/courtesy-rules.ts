import { z } from "zod";
import { formatBRL } from "@/lib/dates";
import type { Email } from "@/lib/email";
import type { SubscriptionStatus } from "./types";

/** Regras puras da cortesia concedida pelo admin (sem banco): validação, texto e a prévia mostrada antes de confirmar. */

const DAY_MS = 86_400_000;
/** Mesmos dias de `COURTESY_DAYS` (billing/courtesy.ts); a action confere pelo `grantCourtesy`, que só aceita esses. */
const ALLOWED_DAYS = [14, 30, 60, 90] as const;

export const courtesySchema = z.object({
  tenantId: z.string().uuid(),
  days: z.union([z.literal(14), z.literal(30), z.literal(60), z.literal(90)]),
  reason: z.string().trim().min(1).max(200),
  notify: z.boolean(),
});
export type CourtesyInput = z.infer<typeof courtesySchema>;

export const COURTESY_CHOICES: readonly number[] = ALLOWED_DAYS;

/** 14 → "14 dias", 30 → "1 mês", 60 → "2 meses"; 0 é a proposta ao cancelar (só desconto). */
export function courtesyLabel(days: number): string {
  if (days === 0) return "Desconto na mensalidade";
  if (days % 30 !== 0) return `${days} dias`;
  const m = days / 30;
  return m === 1 ? "1 mês" : `${m} meses`;
}

const dayMonth = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit" });
const dayMonthYear = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric" });

type PreviewSub = {
  status: SubscriptionStatus;
  nextDueAt: Date | null;
  currentPeriodEnd: Date | null;
  amountCents: number;
};

/**
 * Resumo antes de confirmar. Mesma conta do `grantCourtesy`: soma à próxima cobrança (ou parte de agora, se já
 * passou). Só fala em "próxima cobrança" quando há assinatura vigente (ativa ou em atraso).
 */
export function courtesyPreview(sub: PreviewSub, days: number, now: Date): { endsAt: Date; text: string } {
  const live = sub.status === "active" || sub.status === "past_due";
  const anchor = live ? (sub.nextDueAt ?? sub.currentPeriodEnd ?? now) : now;
  const from = anchor.getTime() > now.getTime() ? anchor : now;
  const endsAt = new Date(from.getTime() + days * DAY_MS);
  const until = dayMonth.format(endsAt);
  const text = live
    ? `Sem cobrança até ${until}. Próxima cobrança: ${until}, ${formatBRL(sub.amountCents)}.`
    : `Sem cobrança até ${until}.`;
  return { endsAt, text };
}

/** Aviso ao responsável. Sem nome de pessoa nem de estabelecimento; só a data. */
export function courtesyEmail(input: { endsAt: Date }): Omit<Email, "to"> {
  const when = dayMonthYear.format(input.endsAt);
  const subject = "Você ganhou uma cortesia na Bubbly";
  const text = [
    "Oi!",
    "",
    `Seu plano está em cortesia: sem cobrança até ${when}. Use tudo normalmente.`,
    "A cobrança volta sozinha no fim, você não precisa fazer nada.",
    "",
    "Bubbly",
  ].join("\n");
  const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><title>${subject}</title></head>
<body style="margin:0;padding:32px 16px;background:#f6f3ff;font-family:Quicksand,'Segoe UI',Helvetica,Arial,sans-serif;color:#2a2340">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:24px;padding:32px 28px">
<tr><td style="font-size:28px;font-weight:700;color:#6d4aff;padding-bottom:20px">bubbly</td></tr>
<tr><td style="font-size:20px;font-weight:700;padding-bottom:8px">Oi!</td></tr>
<tr><td style="font-size:16px;line-height:1.55">Seu plano está em cortesia: <b>sem cobrança até ${when}</b>. Use tudo normalmente. A cobrança volta sozinha no fim, você não precisa fazer nada.</td></tr>
</table></body></html>`;
  return { subject, text, html };
}
