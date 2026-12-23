import "server-only";
import { eq } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { appointments } from "@/db/schema";
import { nextSendable } from "@/features/reminders/quiet";
import { messageFor, type ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";

/** Nova tentativa de entregar o "como pagar": 5 min depois, no máximo 3 vezes, só com 2 h ou mais até o horário. */
export const PAY_RETRY_MS = 5 * 60_000;
export const PAY_MAX_TRIES = 3;
export const PAY_MIN_LEAD_MS = 2 * 3_600_000;
/** Mensagem que o WhatsApp aceitou mas não confirmou (pending/sent) há mais que isso conta como não entregue. */
export const PAY_STUCK_MS = 15 * 60_000;

/** nopay = sem como pagar ainda; code = Pix copia e cola não saiu; resend = reenviar a mensagem; failed = desistimos. */
export type PayState = "nopay" | "code" | "resend" | "failed";

/** Grava o estado das instruções de pagamento do horário. Nunca lança: o envio já aconteceu (ou falhou) antes daqui. */
export async function setPayState(
  tenantId: string,
  appointmentId: string,
  state: PayState | null,
  opts: { retryAt?: Date | null; tries?: number } = {},
): Promise<void> {
  await withTenant(tenantId, (tx) =>
    tx
      .update(appointments)
      .set({
        payInstructionsState: state,
        payInstructionsRetryAt: opts.retryAt ?? null,
        ...(opts.tries === undefined ? {} : { payInstructionsTries: opts.tries }),
      })
      .where(eq(appointments.id, appointmentId)),
  ).catch((e) => log("warn", "pay_state_mark_failed", errCode(e)));
}

export const payRetryAt = (now: Date) => nextSendable(new Date(now.getTime() + PAY_RETRY_MS));

/** Push à responsável: o que aconteceu com a cobrança desta cliente e o que fazer. */
export function payPush(code: ErrorCode | undefined, client: string, when: string): { title: string; body: string } {
  switch (code) {
    case "PAY_NO_WAY":
      return {
        title: "Cadastre como receber o sinal",
        body: `${client} reservou ${when}, mas ainda não tenho como cobrar o sinal. Cadastre a chave Pix em Ajustes que eu mando sozinho.`,
      };
    case "WHATSAPP_OFFLINE":
      return {
        title: "WhatsApp desconectado",
        body: `Não consegui mandar como pagar para ${client} (${when}). Reconecte o WhatsApp em Ajustes e mande pelo cartão do horário.`,
      };
    case "MESSAGES_EXHAUSTED":
    case "MESSAGES_PAUSED":
      return { title: "Suas mensagens pararam", body: messageFor(code) };
    case "WHATSAPP_INVALID_NUMBER":
      return {
        title: "Número recusado pelo WhatsApp",
        body: `O WhatsApp não aceitou o número de ${client} (${when}). Confira o telefone e mande como pagar pelo cartão do horário.`,
      };
    default:
      return {
        title: `Não consegui mandar como pagar para ${client}`,
        body: `Tentei 3 vezes e não chegou (${when}). Mande pelo cartão do horário.`,
      };
  }
}
