import { customerUpdateText, joinedText, openedText } from "@/features/chamados/texts";
import type { TicketReason } from "@/features/chamados/rules";
import type { PhoneTicket, TicketPort } from "@/features/chamados/whatsapp";
import type { MessagingPort } from "@/features/messaging/port";
import type { InboundText } from "@/features/messaging/replies";
import { asksForVideo, detectCommand, type Command } from "./commands";
import type { VideoKey } from "./knowledge";
import {
  ASK_TEXT,
  ASK_WHICH_VIDEO,
  HANDOFF_TEXT,
  NO_VIDEO_TEXT,
  RESUMED_TEXT,
  STOPPED_TEXT,
  VIDEO_INTRO_TEXT,
  menuAnswer,
  menuText,
} from "./menu";
import { toText, type AgentInput, type AgentOutput, type RunLog, type TicketUpdate } from "@/features/suporte-ia/agent";
import type { Sender } from "@/features/suporte-ia/identify";
import { renderTemplate } from "@/features/suporte-ia/templates";
import type { AskBolha } from "./reply";
import type { BolhaStore, OutKind } from "./types";
import type { HumanAlertReason } from "@/features/admin/alerts-text";
import { isSystemEcho } from "@/features/support/messaging";
import { errCode } from "@/lib/log";
import { INTRO, brandName, cleanHistory } from "./voice";

/** Quanto tempo a IA fica calada depois da última mensagem do dono na conversa. */
export const HUMAN_HOURS = 12;
/** Quanto a IA espera a equipe depois de passar a conversa. Se ninguém escrever, volta a responder: a pessoa não fica falando sozinha. */
export const TEAM_WAIT_MINUTES = 30;
/** Mensagens da conversa enviadas ao modelo. */
export const HISTORY_LIMIT = 10;

/** Textos prontos que prometem que alguém da equipe vai aparecer. */
const PROMISES_TEAM: ReadonlySet<string> = new Set(["fallback_humano", "codigo_bloqueado"]);
/** Motivos em que, mesmo com o chamado aberto, a IA cala e espera a equipe. Nos outros ela segue atendendo. */
const WAITS_TEAM: ReadonlySet<HumanAlertReason> = new Set<HumanAlertReason>(["pediu_pessoa", "complicou", "reclamacao"]);

export type BolhaDeps = {
  store: BolhaStore;
  port: MessagingPort;
  ask: AskBolha;
  /** Avisa a equipe que alguém quer uma pessoa (ou escreveu durante o atendimento humano). */
  notifyHuman: (phone: string, text: string, reason: HumanAlertReason) => Promise<void>;
  /** URLs dos vídeos de demonstração; ausente = ainda não gravado. */
  videos: Partial<Record<VideoKey, string>>;
  limits: { perPhone: number; global: number };
  now: () => Date;
  /** Pausa de ritmo humano antes de cada envio (reduz risco de banimento do número). */
  pause: () => Promise<void>;
  /** IA de suporte (chave ligada no admin). Ausente = conversa de vendas de hoje (`ask` + menu). */
  support?: SupportDeps;
  /** Chamados com número. Só a IA de suporte abre; a resposta a um "Esperando você" entra mesmo sem ela. */
  tickets?: TicketPort;
  /** Avisa a equipe pelo número do chamado, sem telefone nem texto. */
  notifyTicket: (number: number, what: "novo" | "resposta" | "reaberto", reason: TicketReason | null) => Promise<void>;
};

export type SupportDeps = {
  identify(phone: string): Promise<Sender>;
  /** Estúdio salvo no contato (escolhido ou vinculado por e-mail) e se o e-mail foi confirmado. */
  contact(phone: string): Promise<{ tenantId: string | null; verified: boolean }>;
  run(input: AgentInput): Promise<{ output: AgentOutput; updated?: TicketUpdate; run?: Pick<RunLog, "tenantId"> }>;
};

/**
 * De qual estúdio é a conversa. O salvo só vale se for da pessoa (ou, para número desconhecido, se veio do
 * código no e-mail); com um estúdio só, é ele; com vários e nenhuma escolha, o agente pergunta.
 */
function pickTenant(sender: Sender, saved: { tenantId: string | null; verified: boolean }): string | null {
  const id = saved.tenantId;
  if (id && (sender.tenants.some((t) => t.id === id) || (sender.kind === "unknown" && saved.verified))) return id;
  return sender.tenants.length === 1 ? sender.tenants[0].id : null;
}

async function conversationContext(support: SupportDeps, phone: string) {
  const [sender, saved] = await Promise.all([support.identify(phone), support.contact(phone)]);
  return { phone, sender, tenantId: pickTenant(sender, saved), verified: saved.verified };
}

/** Falha nos chamados não derruba a conversa: a mensagem já foi gravada e o reenvio cairia como repetida. */
function logTicketError(e: unknown) {
  console.error(JSON.stringify({ level: "error", msg: "bolha_ticket_failed", ...errCode(e) }));
}

export type BolhaResult = {
  handled: boolean;
  reason: "dup" | "ignored" | "owner" | "stopped" | "human" | "command" | "media" | "limit" | "ai" | "fallback" | "support" | "ticket";
};

const VIDEO_CAPTION: Record<VideoKey, string> = {
  simples: "Plano Simples em menos de 1 minuto 💜",
  agenda: "Agenda automática: a IA marca pelo WhatsApp 💜",
  empresa: "Plano Empresa: o salão inteiro numa agenda 💜",
};

/**
 * Uma mensagem recebida no número da Bubbly. Ordem: duplicada → PARAR/VOLTAR → atendimento humano → comando →
 * mídia → limites → IA de suporte (se ligada) ou IA de vendas → menu. Erro de envio sobe para a rota responder 500 e a Evolution reenviar (o id impede
 * gravar duas vezes, mas a resposta já enviada pode repetir: custo aceito, é raro).
 */
export async function handleBolha(msg: InboundText, deps: BolhaDeps): Promise<BolhaResult> {
  if (!msg.phoneDigits) return { handled: false, reason: "ignored" };
  const now = deps.now();
  const phone = `+${msg.phoneDigits}`;
  // Sem legenda, o texto é só um rótulo ("[foto]"): vazio, o chamado grava que veio um arquivo
  const incoming = { text: msg.media ? "" : msg.text, externalId: msg.externalId };
  if (msg.fromMe) {
    // Eco do que a própria Bubbly enviou (tem a marca): não é o dono
    if (isSystemEcho(msg.text)) return { handled: false, reason: "ignored" };
    // O dono assumiu pelo celular: a IA se cala e cada mensagem dele renova o prazo
    await deps.store.saveOwnerMessage(
      { id: msg.externalId, phone, text: msg.text },
      new Date(now.getTime() + HUMAN_HOURS * 3600_000),
      now,
    );
    await deps.tickets?.ownerSpoke(phone, incoming, now);
    return { handled: true, reason: "owner" };
  }
  const media = msg.media === true || !!msg.attachment;

  const rows = await deps.store.history(phone, HISTORY_LIMIT);
  // Se a última saída foi do dono, ele já está na conversa: a pessoa escrever de novo não pede outro aviso
  const ownerIsTalking = rows.findLast((h) => h.role === "out")?.kind === "person";
  const history = cleanHistory(rows.map(({ role, text }) => ({ role, text })));
  const saved = await deps.store.saveIncoming(
    { id: msg.externalId, phone, text: msg.text, kind: media ? "media" : "text" },
    now,
  );
  if (!saved.inserted) return { handled: false, reason: "dup" };
  const { contact } = saved;
  let first = saved.isNew;

  /** `ownWords`: texto escrito pelo modelo, que já se apresenta sozinho; texto fixo ganha a apresentação na 1ª vez. */
  const reply = async (text: string, kind: OutKind, ownWords = false) => {
    const out = brandName(first && !ownWords ? `${INTRO}\n\n${text}` : text);
    first = false;
    await deps.pause();
    await deps.port.sendText(phone, out);
    await deps.store.saveOutgoing({ phone, text: out, kind }, now);
  };

  const waitForTeam = () => deps.store.setHumanUntil(phone, new Date(now.getTime() + TEAM_WAIT_MINUTES * 60_000));

  const ticketing = !!(deps.support && deps.tickets);

  type Draft = { reason: TicketReason; title: string | null; summary: string; ticket: number | null; tenantId?: string | null };

  /** `null` = sem chamado (IA desligada ou banco fora): quem chama não pode citar número. */
  const openTicket = async ({ reason, title, summary, ticket, tenantId }: Draft) => {
    if (!deps.support || !deps.tickets) return null;
    try {
      const tenant = tenantId !== undefined ? tenantId : (await conversationContext(deps.support, phone)).tenantId;
      return await deps.tickets.open(
        { phone, tenantId: tenant, reason, title, summary, hinted: ticket, text: incoming.text, externalId: incoming.externalId },
        now,
      );
    } catch (e) {
      logTicketError(e);
      return null;
    }
  };

  /** Único caminho para passar à equipe. `plain` é o texto de quando a IA está desligada. */
  const handoff = async (draft: Draft, plain: string, kind: OutKind) => {
    const { reason, summary } = draft;
    const opened = await openTicket(draft);
    if (opened) await reply(opened.joined ? joinedText(opened.number) : openedText(opened.number, opened.title), kind);
    else await reply(ticketing ? renderTemplate("passei_para_equipe", {}) : plain, kind);
    if (!ticketing || WAITS_TEAM.has(reason)) await waitForTeam();
    if (opened) await deps.notifyTicket(opened.number, opened.joined ? "resposta" : "novo", reason);
    else await deps.notifyHuman(phone, summary || msg.text, reason);
  };

  /** Resposta a um "Esperando você" entra no chamado pelo código, sem depender do modelo. */
  const answerWaiting = async () => {
    if (!deps.tickets) return null;
    let number: number | null;
    try {
      number = await deps.tickets.answerWaiting(phone, incoming, now);
    } catch (e) {
      logTicketError(e);
      return null;
    }
    if (number !== null) await deps.notifyTicket(number, "resposta", null);
    return number;
  };

  /** O mesmo, fora do silêncio: a pessoa recebe a confirmação no lugar da resposta automática. */
  const acknowledgeWaiting = async () => {
    const number = await answerWaiting();
    if (number !== null) await reply(customerUpdateText(number, "respondeu"), "fixed");
    return number !== null;
  };

  const sendVideo = async (video: VideoKey) => {
    const url = deps.videos[video];
    if (!url || !deps.port.sendVideo) return reply(NO_VIDEO_TEXT, "fixed");
    if (first) await reply(VIDEO_INTRO_TEXT, "fixed");
    await deps.pause();
    await deps.port.sendVideo(phone, url, VIDEO_CAPTION[video]);
    await deps.store.saveOutgoing({ phone, text: `[vídeo ${video}]`, kind: "video" }, now);
  };

  let cmd: Command | null = media ? null : detectCommand(msg.text);
  // Resposta à pergunta "qual vídeo?": "agenda automática" sozinho já basta
  if (!media && !cmd && history.at(-1)?.text.endsWith(ASK_WHICH_VIDEO)) {
    const again = detectCommand(`video ${msg.text}`);
    if (again?.kind === "video" && again.video) cmd = again;
  }

  if (cmd?.kind === "stop") {
    await deps.store.setOptOut(phone, now);
    await reply(STOPPED_TEXT, "fixed");
    return { handled: true, reason: "command" };
  }
  if (contact.optedOutAt) {
    if (cmd?.kind !== "resume") return { handled: false, reason: "stopped" };
    await deps.store.setOptOut(phone, null);
    await reply(RESUMED_TEXT, "fixed");
    return { handled: true, reason: "command" };
  }
  if (contact.humanUntil && contact.humanUntil > now) {
    // O aviso do chamado, quando há, substitui o "esperando"
    if ((await answerWaiting()) === null && !ownerIsTalking) await deps.notifyHuman(phone, msg.text, "esperando");
    return { handled: true, reason: "human" };
  }

  if (cmd) {
    if (cmd.kind === "human" || (cmd.kind === "menu" && cmd.option === 6)) {
      await handoff({ reason: "pediu_pessoa", title: null, summary: "", ticket: null }, HANDOFF_TEXT, "fixed");
    } else if (cmd.kind === "video") {
      if (cmd.video) await sendVideo(cmd.video);
      else await reply(ASK_WHICH_VIDEO, "fixed");
    } else if (cmd.kind === "menu") {
      await reply(menuAnswer(cmd.option) ?? menuText(), "menu");
    } else {
      // VOLTAR sem ter parado: é só conversa
      await reply(menuText(), "menu");
    }
    return { handled: true, reason: "command" };
  }

  if (media) {
    if (!(await acknowledgeWaiting())) await reply(ASK_TEXT, "fixed");
    return { handled: true, reason: "media" };
  }

  const [mine, all] = await Promise.all([deps.store.aiCountToday(phone, now), deps.store.aiCountToday(null, now)]);
  if (mine >= deps.limits.perPhone || all >= deps.limits.global) {
    if (!(await acknowledgeWaiting())) await reply(menuText(), "menu");
    return { handled: true, reason: "limit" };
  }

  // Com a IA ligada, quem decide é o agente (`atualizar_chamado`)
  if (!deps.support && (await acknowledgeWaiting())) return { handled: true, reason: "ticket" };

  if (deps.support) {
    const [conversation, tickets] = await Promise.all([
      conversationContext(deps.support, phone),
      deps.tickets?.forPhone(phone, now).catch((e: unknown) => {
        logTicketError(e);
        return [] as PhoneTicket[];
      }) ?? [],
    ]);
    const ctx = { ...conversation, tickets };
    // O agente nunca lança: erro e saída inválida já viram o template de fallback com aviso à equipe
    const { output, updated, run } = await deps.support.run({ phone, text: msg.text, messageId: msg.externalId, history, ctx });
    // O agente pode ter descoberto o estúdio nesta mensagem (escolha ou código do e-mail)
    const tenantId = run?.tenantId ?? ctx.tenantId;
    // O handoff já avisa. "Deu certo" não precisa de ninguém
    if (updated && updated.action !== "confirmar" && output.kind !== "handoff") {
      const before = tickets.find((t) => t.number === updated.number);
      await deps.notifyTicket(updated.number, before?.status === "resolved" ? "reaberto" : "resposta", before?.reason ?? null);
    }
    // Toda saída do agente custou uma chamada ao modelo: grava como `ai` para contar no limite do dia
    if (output.kind === "handoff") {
      const { reason, title, summary, ticket } = output;
      await handoff({ reason, title, summary, ticket, tenantId }, toText(output), "ai");
    } else if (ticketing && output.kind === "template" && output.id === "codigo_bloqueado") {
      await handoff({ reason: "nao_sei", title: "Confirmar a conta", summary: "", ticket: null, tenantId }, toText(output), "ai");
    } else {
      await reply(toText(output), "ai", output.kind === "reply");
      // O texto diz que a equipe foi avisada. Sem silenciar: a próxima mensagem tenta de novo
      if (output.kind === "template" && PROMISES_TEAM.has(output.id)) await deps.notifyHuman(phone, msg.text, "falha");
    }
    return { handled: true, reason: "support" };
  }

  const out = await deps.ask(history, msg.text);
  if (!out) {
    await reply(menuText(), "menu");
    return { handled: true, reason: "fallback" };
  }
  await reply(out.text, "ai", true);
  // O modelo não decide sozinho mandar mídia: só se a pessoa pediu vídeo nesta mensagem
  if (out.video && asksForVideo(msg.text)) await sendVideo(out.video);
  if (out.handoff) {
    await waitForTeam();
    await deps.notifyHuman(phone, msg.text, "nao_sei");
  }
  return { handled: true, reason: "ai" };
}
