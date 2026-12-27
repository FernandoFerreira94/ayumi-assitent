// Regras puras dos chamados: situações, transições, títulos e limites (testáveis sem banco).
import { preview } from "@/features/support/rules";
import type { HandoffReason } from "@/features/suporte-ia/agent";

/** Prazo para o "não deu certo" reabrir; depois dele, abre um chamado novo. */
export const REOPEN_DAYS = 7;
/** Esperando a pessoa há tanto tempo sem resposta, o chamado encerra sozinho. */
export const AUTO_CLOSE_DAYS = 7;
/** Sem resposta há tanto tempo, quem responde no sistema ganha um lembrete (um por pergunta). */
export const NUDGE_HOURS = 24;
/** Não resolvidos por pessoa: passando disso, o assunto entra no mais recente. */
export const MAX_OPEN = 3;
/** Mesmo motivo dentro desta janela é o mesmo assunto, não um chamado novo. */
export const SAME_REASON_MINUTES = 10;
export const NEW_PER_DAY = 5;
export const TITLE_MAX = 60;
export const SUMMARY_MAX = 300;

export type TicketStatus = "open" | "in_progress" | "waiting" | "resolved";
export type TicketEvent =
  | "customer_message"
  | "customer_confirm"
  | "team_reply"
  | "team_ask"
  | "team_check"
  | "team_resolve"
  | "reopen"
  | "auto_close";
export type TicketReason = HandoffReason;
export type TicketRef = {
  number: number;
  title: string;
  status: TicketStatus;
  reason: TicketReason | null;
  resolvedAt: Date | null;
  createdAt: Date;
};

export const STATUS_LABEL: Record<TicketStatus, string> = {
  open: "Aberto",
  in_progress: "Em andamento",
  waiting: "Esperando você",
  resolved: "Concluído",
};

/** O que cada evento faz em cada situação; situação ausente = não permitido. */
const TRANSITIONS: Record<TicketEvent, Partial<Record<TicketStatus, TicketStatus>>> = {
  customer_message: { open: "open", in_progress: "in_progress", waiting: "open" },
  team_reply: { open: "in_progress", in_progress: "in_progress", waiting: "in_progress" },
  team_ask: { open: "waiting", in_progress: "waiting", waiting: "waiting" },
  team_resolve: { open: "resolved", in_progress: "resolved", waiting: "resolved" },
  reopen: { resolved: "open" },
  auto_close: { waiting: "resolved" },
  team_check: { open: "waiting", in_progress: "waiting", waiting: "waiting" },
  customer_confirm: { waiting: "resolved" },
};

export function nextStatus(s: TicketStatus, e: TicketEvent): TicketStatus | null {
  return TRANSITIONS[e][s] ?? null;
}

/** A mensagem inteira, nunca um pedaço: "sim, mas…" é um problema, não uma confirmação. */
const IT_WORKED: ReadonlySet<string> = new Set([
  "sim",
  "deu certo",
  "sim deu certo",
  "deu certo sim",
  "funcionou",
  "sim funcionou",
  "resolveu",
  "resolvido",
  "deu certo obrigada",
  "deu certo obrigado",
  "funcionou obrigada",
  "funcionou obrigado",
  "agora foi",
]);

/** Os únicos emojis que acompanham um sim sem pôr em dúvida. */
const CHEERS = /[💜❤💖👍👏🙌🙏😊😄😁😃🥰😍🎉✅✨🫧]/gu;
/** Pergunta ou qualquer outro emoji: mesmo com as palavras de um sim, não confirma. */
const DOUBT = /[?？❓❔⁉]|\p{Extended_Pictographic}/u;

/** Resposta curta ao "Deu certo por aí?", reconhecida sem o modelo. Ignora acento, pontuação, emoji e maiúscula. */
export function saysItWorked(text: string): boolean {
  if (DOUBT.test(text.replace(CHEERS, ""))) return false;
  const plain = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
  return IT_WORKED.has(plain);
}

export type Ask = {
  wa_status: string;
  wa_claimed_at: string | Date | null;
  read_at: string | Date | null;
  created_at: string | Date;
};

/**
 * Desde quando a pessoa pode ter visto a pergunta; `null` = não chegou nela. Sem salão não há app, e a leitura
 * nunca é marcada.
 */
export function askSeenAt(ask: Ask): Date | null {
  if (ask.wa_status === "sent") return new Date(ask.wa_claimed_at ?? ask.created_at);
  if (ask.wa_status === "none") return new Date(ask.created_at);
  const unsent = ask.wa_status === "failed" || ask.wa_status === "skipped";
  return unsent && ask.read_at ? new Date(ask.read_at) : null;
}

export function canReopen(t: { status: TicketStatus; resolvedAt: Date | null }, now: Date): boolean {
  if (t.status !== "resolved" || !t.resolvedAt) return false;
  return now.getTime() - t.resolvedAt.getTime() <= REOPEN_DAYS * 86_400_000;
}

export function titleFrom(body: string): string {
  return preview(body.trim().split("\n")[0]!, TITLE_MAX);
}

const DEFAULT_TITLE: Record<TicketReason, string> = {
  dinheiro: "Dúvida de pagamento",
  cancelamento: "Pedido de cancelamento",
  exclusao: "Apagar conta ou dados",
  reembolso: "Pedido de reembolso",
  bug: "Problema no app",
  reclamacao: "Reclamação",
  pediu_pessoa: "Quer falar com uma pessoa",
  nao_sei: "Dúvida",
  complicou: "Precisa de ajuda da equipe",
};

export function defaultTitle(r: TicketReason): string {
  return DEFAULT_TITLE[r];
}

/**
 * Chamado em que o novo assunto deve entrar, para não repetir; `null` = abrir um novo.
 * `open` são os não resolvidos da pessoa; `hinted` é o número que o modelo sugeriu.
 */
export function joinTarget(open: TicketRef[], reason: TicketReason, hinted: number | null, now: Date): number | null {
  if (open.some((t) => t.number === hinted)) return hinted;
  const newestFirst = [...open].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const sameSubject = newestFirst.find(
    (t) => t.reason === reason && now.getTime() - t.createdAt.getTime() < SAME_REASON_MINUTES * 60_000,
  );
  if (sameSubject) return sameSubject.number;
  return open.length >= MAX_OPEN ? newestFirst[0]!.number : null;
}
