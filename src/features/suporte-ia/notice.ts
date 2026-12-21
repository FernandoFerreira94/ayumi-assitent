import { MessagingRejectedError, type MessagingPort } from "@/features/messaging/port";
import { renderTemplate, type TemplateId } from "./templates";

export type NoticeResult = "enviado" | "ja_enviado" | "recusado" | "sem_telefone" | "opt_out" | "desligado";

export type NoticeDeps = {
  enabled: boolean;
  /** Dona do estúdio; null = sem telefone cadastrado. */
  owner(tenantId: string): Promise<{ phone: string; name: string } | null>;
  /** A pessoa mandou PARAR no número de suporte. */
  optedOut(phone: string): Promise<boolean>;
  /** Número de suporte; null = não configurado. */
  port: Pick<MessagingPort, "sendText"> | null;
  /** Grava o aviso na conversa antes de enviar; false = esse id já existe (outra rodada já cuidou). */
  claim(notice: { id: string; phone: string; text: string }, now: Date): Promise<boolean>;
  release(id: string): Promise<void>;
  now(): Date;
};

/**
 * Aviso iniciado pela Bubbly, sem IA. `onceKey` identifica a ocorrência (ex.: o dia do fim do teste): o mesmo aviso
 * sai uma vez só por estúdio e chave. Falha temporária libera a reserva e sobe para a próxima rodada tentar de novo;
 * número recusado pelo WhatsApp mantém a reserva, porque insistir não adianta.
 */
export async function sendSupportNotice(
  tenantId: string,
  template: TemplateId,
  onceKey: string,
  deps: NoticeDeps,
): Promise<NoticeResult> {
  if (!deps.enabled || !deps.port) return "desligado";
  const owner = await deps.owner(tenantId);
  if (!owner) return "sem_telefone";
  if (await deps.optedOut(owner.phone)) return "opt_out";
  const id = `notice:${template}:${tenantId}:${onceKey}`;
  const text = renderTemplate(template, { nome: owner.name });
  if (!(await deps.claim({ id, phone: owner.phone, text }, deps.now()))) return "ja_enviado";
  try {
    await deps.port.sendText(owner.phone, text);
    return "enviado";
  } catch (e) {
    if (e instanceof MessagingRejectedError) return "recusado";
    await deps.release(id);
    throw e;
  }
}
