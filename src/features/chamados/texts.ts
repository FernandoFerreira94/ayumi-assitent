// Textos dos chamados (puros). Os push levam só número e motivo, nunca nome, telefone, título ou
// mensagem: passam pelos servidores da Apple/Google e o tópico do ntfy é público.
import { HUMAN_ALERT_REASON } from "@/features/admin/alerts-text";
import type { PushPayload } from "@/features/push/port";
import type { TicketReason } from "./rules";

const NEWS_BY_WHATSAPP = "Te aviso por aqui quando tiver novidade 🫧";

export function openedText(n: number, title: string): string {
  return `Abri o chamado #${n}: ${title}. ${NEWS_BY_WHATSAPP}`;
}

/** Chamado aberto pelo app: a confirmação que chega no WhatsApp. */
export function receivedText(n: number, title: string): string {
  return `Recebemos o chamado #${n}: ${title}. ${NEWS_BY_WHATSAPP}`;
}

export function joinedText(n: number): string {
  return `Juntei isso ao seu chamado #${n}. ${NEWS_BY_WHATSAPP}`;
}

const ASK_FOOTER = "Me responde por aqui que eu encaminho.";

export function teamText(kind: "reply" | "ask" | "resolve", n: number, body: string): string {
  if (kind === "resolve") return `Chamado #${n} resolvido ✅\n${body}\n\nDeu certo por aí?`;
  const reply = `Sobre o chamado #${n}:\n${body}`;
  return kind === "ask" ? `${reply}\n\n${ASK_FOOTER}` : reply;
}

/** O número do chamado se o texto enviado é um "Pedir informação"; senão `null`. */
export function askedTicket(text: string): number | null {
  const found = text.endsWith(ASK_FOOTER) ? /^Sobre o chamado #(\d+):\n/.exec(text) : null;
  return found ? Number(found[1]) : null;
}

export function autoClosedText(n: number): string {
  return `Encerrei o chamado #${n} porque ficou sem resposta. Se ainda precisar, é só me escrever 🫧`;
}

export function customerUpdateText(n: number, what: "respondeu" | "reabriu" | "confirmou"): string {
  if (what === "confirmou") return "Que bom que deu certo! 💜";
  const done = what === "respondeu" ? "Anotei no" : "Reabri o";
  return `${done} chamado #${n} e já avisei a equipe 💜`;
}

export function ticketPush(n: number): PushPayload {
  return {
    title: "bubbly",
    body: `Novidade no chamado #${n}.`,
    url: `/ajustes/suporte?chamado=${n}`,
    tag: `chamado-${n}`,
  };
}

export function ownerTicketAlert(
  n: number,
  what: "novo" | "resposta" | "reaberto",
  reason: TicketReason | null,
): PushPayload {
  const body = {
    novo: `Chamado #${n}: ${reason ? HUMAN_ALERT_REASON[reason] : "aberto pelo app"}.`,
    resposta: `Resposta no chamado #${n}.`,
    reaberto: `Chamado #${n} reaberto.`,
  }[what];
  return { title: "Bubbly Admin", body, url: `/admin/suporte?chamado=${n}`, tag: `chamado-${n}` };
}
