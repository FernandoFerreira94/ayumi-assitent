// Textos dos chamados (puros). Os push levam só número e motivo, nunca nome, telefone, título ou
// mensagem: passam pelos servidores da Apple/Google e o tópico do ntfy é público.
import { HUMAN_ALERT_REASON } from "@/features/admin/alerts-text";
import type { PushPayload } from "@/features/push/port";
import type { RunResult } from "./agente/rules";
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

const CHECK_FOOTER = "Deu certo por aí?";

export function teamText(kind: "reply" | "ask" | "resolve" | "check", n: number, body: string): string {
  if (kind === "resolve") return `Chamado #${n} resolvido ✅\n${body}\n\n${CHECK_FOOTER}`;
  const reply = `Sobre o chamado #${n}:\n${body}`;
  if (kind === "reply") return reply;
  return `${reply}\n\n${kind === "ask" ? ASK_FOOTER : CHECK_FOOTER}`;
}

/** O número do chamado se o texto é uma mensagem da equipe que termina com `footer`; senão `null`. */
function ticketEndingWith(text: string, footer: string): number | null {
  const found = text.endsWith(footer) ? /^Sobre o chamado #(\d+):\n/.exec(text) : null;
  return found ? Number(found[1]) : null;
}

/** O número do chamado se o texto enviado pergunta se deu certo; senão `null`. */
export function checkedTicket(text: string): number | null {
  return ticketEndingWith(text, CHECK_FOOTER);
}

/** O número do chamado se o texto enviado espera resposta ("Pedir informação" ou "Deu certo por aí?"). */
export function askedTicket(text: string): number | null {
  return ticketEndingWith(text, ASK_FOOTER) ?? checkedTicket(text);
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

/** Aviso ao dono de que o agente terminou. Como os outros: sem título, causa ou mensagem. */
export function suggestionAlert(n: number, result: RunResult): PushPayload {
  const body = result === "so_equipe" ? `Chamado #${n}: investigado, precisa de você.` : `Chamado #${n}: sugestão pronta.`;
  return { title: "Bubbly Admin", body, url: `/admin/suporte?chamado=${n}`, tag: `chamado-${n}` };
}
