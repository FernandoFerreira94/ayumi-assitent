// Textos dos chamados (puros). Os push levam só número e motivo, nunca nome, telefone, título ou
// mensagem: passam pelos servidores da Apple/Google e o tópico do ntfy é público.
import { HUMAN_ALERT_REASON } from "@/features/admin/alerts-text";
import type { PushPayload } from "@/features/push/port";
import { APP_URL } from "@/features/suporte-ia/guia/tipos";
import type { RunResult } from "./agente/rules";
import type { TicketReason } from "./rules";

const NEWS_BY_WHATSAPP = "Te aviso por aqui quando tiver novidade 🫧";

export function ticketLink(n: number): string {
  return `${APP_URL}/ajustes/suporte?chamado=${n}`;
}

/** `inApp`: quem tem acesso ao sistema é respondido lá, e o WhatsApp só avisa. */
export function openedText(n: number, title: string, inApp: boolean): string {
  if (!inApp) return `Abri o chamado #${n}: ${title}. ${NEWS_BY_WHATSAPP}`;
  return `Abri o chamado #${n}: ${title}.\nA resposta vai chegar dentro do sistema, e eu te aviso aqui quando chegar 🫧\n${ticketLink(n)}`;
}

/** Chamado aberto pelo app: a confirmação gravada no chamado. */
export function receivedBody(n: number): string {
  return `Recebemos o chamado #${n}. A resposta vai chegar dentro do sistema, e eu te aviso quando chegar 🫧`;
}

/** A mesma confirmação no WhatsApp, com o link. */
export function receivedText(n: number): string {
  return `${receivedBody(n)}\n${ticketLink(n)}`;
}

export type NoticeKind = "reply" | "ask" | "check" | "resolve" | "nudge" | "auto_close";

const NOTICES: Record<NoticeKind, (n: number) => string> = {
  reply: (n) => `A equipe respondeu o seu chamado #${n}. Veja no sistema:`,
  ask: (n) => `A equipe precisa de uma resposta sua no chamado #${n}. Abra o sistema para ver e responder:`,
  check: (n) => `A equipe respondeu o chamado #${n} e quer saber se deu certo. Abra o sistema para ver e responder:`,
  nudge: (n) => `A equipe ainda espera a sua resposta no chamado #${n}. Abra o sistema para ver e responder:`,
  resolve: (n) => `Seu chamado #${n} foi concluído ✅ Veja a nota no sistema:`,
  auto_close: (n) =>
    `Encerrei o chamado #${n} porque ficou sem resposta. Se ainda precisar, responda no sistema em até 7 dias:`,
};

/** Aviso no WhatsApp de chamado respondido no sistema: nunca leva o texto da equipe nem o título. */
export function noticeText(kind: NoticeKind, n: number): string {
  return `${NOTICES[kind](n)}\n${ticketLink(n)}`;
}

export const NUDGE_BODY = "Lembrete: a equipe ainda espera a sua resposta neste chamado.";

/** O encerramento gravado no chamado de quem responde no sistema. */
export function autoClosedBody(n: number): string {
  return `Encerrei o chamado #${n} porque ficou sem resposta. Se ainda precisar, é só escrever aqui em até 7 dias.`;
}

export function onlyInSystemText(n: number): string {
  return `Por aqui é só consulta 💜 Para a equipe receber, responda no chamado:\n${ticketLink(n)}`;
}

export function alreadyOpenText(n: number): string {
  return `Você já tem o chamado #${n}. Para a equipe receber, escreva nele:\n${ticketLink(n)}`;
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

/** O número do chamado se o texto é um dos avisos que pedem resposta no sistema; senão `null`. */
function noticeAsking(text: string): number | null {
  const n = Number(/#(\d+)/.exec(text)?.[1]);
  return (["ask", "check", "nudge"] as const).some((kind) => text === noticeText(kind, n)) ? n : null;
}

/** O número do chamado se o texto enviado espera resposta ("Pedir informação", "Deu certo por aí?" ou o lembrete). */
export function askedTicket(text: string): number | null {
  return ticketEndingWith(text, ASK_FOOTER) ?? checkedTicket(text) ?? noticeAsking(text);
}

export function autoClosedText(n: number): string {
  return `Encerrei o chamado #${n} porque ficou sem resposta. Se ainda precisar, é só me escrever 🫧`;
}

export function customerUpdateText(n: number, what: "respondeu" | "reabriu" | "confirmou"): string {
  if (what === "confirmou") return "Que bom que deu certo! 💜";
  const done = what === "respondeu" ? "Anotei no" : "Reabri o";
  return `${done} chamado #${n} e já avisei a equipe 💜`;
}

/** `awaits`: a equipe perguntou algo e espera a pessoa. */
export function ticketPush(n: number, awaits: boolean): PushPayload {
  return {
    title: "bubbly",
    body: awaits ? `A equipe espera sua resposta no chamado #${n}.` : `Novidade no chamado #${n}.`,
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
