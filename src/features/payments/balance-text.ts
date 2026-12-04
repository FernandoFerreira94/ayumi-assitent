import { formatBRL } from "@/lib/dates";

/**
 * Mensagem do link do restante (WhatsApp), mandada ao fim do atendimento. Sem saudação nem pergunta: não abre
 * conversa, só leva o valor e o link. Texto a aprovar pelo usuário antes do merge. Puro, para testar sem banco.
 */
export function balanceLinkText(a: { service: string; paidCents: number; restCents: number; url: string }): string {
  return [
    `Pagamento do restante · ${a.service}`,
    ...(a.paidCents > 0 ? [`Sinal já pago: ${formatBRL(a.paidCents)}`] : []),
    `Falta: ${formatBRL(a.restCents)}`,
    "Pague por Pix ou cartão:",
    a.url,
  ].join("\n");
}
