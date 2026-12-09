import type { Notice } from "./notice";

/** Envio de mensagens de WhatsApp. A implementação real (Evolution) fica atrás desta porta. */
export interface MessagingPort {
  /** Devolve o id da mensagem no WhatsApp (null se o provedor não informar), para o eco do webhook não duplicar. */
  sendText(toE164: string, text: string): Promise<{ id: string | null }>;
  /**
   * Aviso iniciado pelo salão. Evolution manda `notice.text`; a Meta escolhe entre o texto (janela de 24h aberta) e o
   * modelo aprovado de `notice.kind` com `notice.vars`. Resposta a mensagem da cliente continua em `sendText`.
   */
  sendNotice(toE164: string, notice: Notice): Promise<{ id: string | null }>;
  /** Vídeo por URL pública, com legenda (usado pelo bot da Bubbly; os salões não mandam vídeo). */
  sendVideo?(toE164: string, url: string, caption: string): Promise<{ id: string | null }>;
  /** Foto avulsa da dona (JPEG em base64, sem guardar o arquivo em lugar nenhum), com legenda opcional. */
  sendImage?(toE164: string, base64: string, caption: string): Promise<{ id: string | null }>;
}

/** WhatsApp desconectado/credencial inválida: precisa reconectar. */
export class MessagingOfflineError extends Error {}
/** O WhatsApp recusou este envio (ex.: número sem WhatsApp, 400): tentar de novo não adianta. */
export class MessagingRejectedError extends Error {}
/** Falha temporária (rede, 5xx): vale tentar de novo. */
export class MessagingTransientError extends Error {}

/** Motivo curto da falha para log (classe + status). Nunca inclui telefone nem texto da mensagem. */
export const sendFailReason = (e: unknown) =>
  e instanceof MessagingOfflineError
    ? `offline:${e.message}`
    : e instanceof MessagingRejectedError
      ? `rejected:${e.message}`
      : e instanceof MessagingTransientError
        ? `transient:${e.message}`
        : `error:${e instanceof Error ? e.name : typeof e}`;
