import { looksLikeAnswer } from "./ai-policy";
import { isOptionReply, parseIntent } from "./replies";

/**
 * Mensagem solta (sem lembrete em aberto) que pede, de forma clara, para remarcar ou cancelar. Só regra de palavras:
 * sem IA, sem custo. Confirmar, número sozinho, pergunta, texto longo e mídia nunca valem.
 */
export function looseRequestIntent(text: string, media: boolean): "cancel" | "reschedule" | null {
  if (media || !looksLikeAnswer(text) || isOptionReply(text)) return null;
  const intent = parseIntent(text);
  return intent === "cancel" || intent === "reschedule" ? intent : null;
}
