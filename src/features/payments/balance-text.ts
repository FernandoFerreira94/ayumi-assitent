import { formatBRL } from "@/lib/dates";
import { firstName } from "@/lib/names";

/**
 * Mensagem do link do restante (WhatsApp). Texto (a aprovar pelo usuário antes do merge): lembra do sinal já pago e diz só o
 * que falta. Puro, para testar sem banco.
 */
export function balanceLinkText(a: {
  client: string;
  service: string;
  /** "hoje às 14h", "amanhã às 9h"… (`slotLabel`) */
  slot: string;
  paidCents: number;
  restCents: number;
  url: string;
}): string {
  const first = `Oi, ${firstName(a.client)}!`;
  return a.paidCents > 0
    ? `${first} Já recebi seu sinal de ${formatBRL(a.paidCents)}. Falta ${formatBRL(a.restCents)} do atendimento de ${a.service} ${a.slot}. Pode pagar por Pix ou cartão:\n${a.url}\nObrigada! 💜`
    : `${first} Segue o link para pagar ${formatBRL(a.restCents)} do seu atendimento de ${a.service} ${a.slot}:\n${a.url}\nPix ou cartão. Obrigada! 💜`;
}
