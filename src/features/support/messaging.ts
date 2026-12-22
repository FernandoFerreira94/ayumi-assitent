import { messagingForInstance } from "@/features/messaging/evolution";
import type { MessagingPort } from "@/features/messaging/port";
import { SUPPORT_INSTANCE } from "./wa-instance";

/**
 * O WhatsApp devolve `fromMe` também para o que a própria Bubbly envia. Tudo que sai pelo número de suporte termina
 * com este caractere invisível: `fromMe` sem a marca é o dono escrevendo pelo celular.
 */
const MARK = "\u2063";

export const markSystem = (text: string): string => text + MARK;

/** Aceita o texto já cortado (`trim`) pelo caminho do webhook. */
export const isSystemEcho = (text: string): boolean => text.trimEnd().endsWith(MARK);

/** Embrulha o porto para marcar texto, aviso e legendas; métodos opcionais ausentes seguem ausentes. */
export function withSystemMark(port: MessagingPort): MessagingPort {
  const marked: MessagingPort = {
    sendText: (to, text) => port.sendText(to, markSystem(text)),
    sendNotice: (to, notice) => port.sendNotice(to, { ...notice, text: markSystem(notice.text) }),
  };
  const { sendVideo, sendImage } = port;
  if (sendVideo) marked.sendVideo = (to, url, caption) => sendVideo.call(port, to, url, markSystem(caption));
  if (sendImage) marked.sendImage = (to, b64, caption) => sendImage.call(port, to, b64, markSystem(caption));
  return marked;
}

/** Único ponto que abre o número de suporte para envio: garante a marca em tudo que sai. */
export function supportMessaging(): MessagingPort | null {
  const port = messagingForInstance(SUPPORT_INSTANCE);
  return port ? withSystemMark(port) : null;
}
