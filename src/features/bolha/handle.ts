import {
  alreadyOpenText,
  askedTicket,
  checkedTicket,
  customerUpdateText,
  joinedText,
  onlyInSystemText,
  openedText,
  ticketLink,
} from "@/features/chamados/texts";
import { saysItWorked, type TicketReason } from "@/features/chamados/rules";
import type { OpenInput, PhoneTicket, TicketPort } from "@/features/chamados/whatsapp";
import type { MessagingPort } from "@/features/messaging/port";
import type { InboundText } from "@/features/messaging/replies";
import { asksForVideo, detectCommand, namesVideo, normalize, type Command } from "./commands";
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
import { BLOCKED_TEXT, renderTemplate } from "@/features/suporte-ia/templates";
import type { AskBolha, HistoryItem } from "./reply";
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
/** Quanto a resposta espera o aviso à equipe: o push não tem tempo limite próprio. */
export const ALERT_WAIT_MS = 5_000;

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
  /** Comandos do dono do produto pelo próprio número. `run` devolve null quando não é comando. */
  owner?: {
    matches(phoneDigits: string): Promise<boolean>;
    run(i: { phone: string; text: string; messageId: string; history: HistoryItem[] }): Promise<{ text: string; ai: boolean } | null>;
  };
  /** Avisa a equipe pelo número do chamado, sem telefone nem texto. */
  notifyTicket: (number: number, what: "novo" | "resposta" | "reaberto", reason: TicketReason | null) => Promise<void>;
};

export type SupportDeps = {
  identify(phone: string): Promise<Sender>;
  /** Estúdio salvo no contato (escolhido ou vinculado por e-mail) e se o e-mail foi confirmado. */
  contact(phone: string): Promise<{ tenantId: string | null; verified: boolean }>;
  run(
    input: AgentInput,
  ): Promise<{ output: AgentOutput; updated?: TicketUpdate; onlyInSystem?: number; run?: Pick<RunLog, "tenantId"> }>;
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

/** Aviso que falha ou demora não impede a resposta. Passado o limite, ele segue sozinho. */
async function alertSafely(send: () => Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<void>((resolve) => (timer = setTimeout(resolve, ALERT_WAIT_MS)));
  await Promise.race([Promise.resolve().then(send).catch(logTicketError), limit]);
  clearTimeout(timer);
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

  /** `at`: de quem é a conversa, quando quem chama já descobriu. */
  type Draft = {
    reason: TicketReason;
    title: string | null;
    summary: string;
    ticket: number | null;
    at?: { sender: Sender; tenantId: string | null };
  };

  /** O aviso vai antes da resposta: se o envio falhar, o reenvio cai como repetido e ninguém saberia. */
  const alertTicket = (...alert: Parameters<BolhaDeps["notifyTicket"]>) => alertSafely(() => deps.notifyTicket(...alert));

  /** `null` = sem chamado (IA desligada ou banco fora): quem chama não pode citar número. */
  const openTicket = async (
    { reason, title, summary, ticket, at }: Draft,
    ids: Pick<OpenInput, "externalId" | "storedAs">,
  ) => {
    if (!deps.support || !deps.tickets) return null;
    try {
      const { sender, tenantId } = at ?? (await conversationContext(deps.support, phone));
      // Sem salão escolhido entre vários, o assunto não pode cair no chamado que a dona de um deles vê
      const severalSalons = !tenantId && sender.tenants.length > 1;
      return await deps.tickets.open(
        { phone, tenantId, reason, title, summary, hinted: ticket, text: incoming.text, ...(severalSalons && { severalSalons }), ...ids },
        now,
      );
    } catch (e) {
      logTicketError(e);
      return null;
    }
  };

  /** O que o agente já gravou num chamado nesta mensagem, e como avisar a equipe disso. */
  type Written = TicketUpdate & { alert: () => Promise<void> };

  /**
   * Único caminho para passar à equipe. `plain` é o texto de quando a IA está desligada. `blocked`: o motivo dito
   * antes do número e o texto de quando o chamado não abre. `onlyInSystem`: chamado em que o agente tentou gravar
   * e só se responde no sistema.
   */
  const handoff = async (
    draft: Draft,
    plain: string,
    kind: OutKind,
    {
      written,
      blocked,
      onlyInSystem,
    }: { written?: Written; blocked?: { lead: string; fallback: string }; onlyInSystem?: number } = {},
  ) => {
    const { reason, summary } = draft;
    // A mensagem já está no chamado atualizado. Sendo outro assunto, precisa de id próprio: com o mesmo, `open`
    // a tomaria por webhook repetido e devolveria o primeiro chamado
    const apart = !!written && (written.action === "confirmar" || draft.ticket !== written.number);
    const id = incoming.externalId;
    // `storedAs`: se o assunto cair no próprio chamado atualizado, a mensagem não entra de novo
    const opened = await openTicket(draft, apart ? { externalId: `${id}:handoff`, storedAs: id } : { externalId: id });
    // Juntou num chamado respondido no sistema: nada foi gravado, então a equipe só é chamada se for caso de pessoa
    const kept = !!(opened?.joined && opened.inApp);
    const alertHuman = () => alertSafely(() => deps.notifyHuman(phone, summary || msg.text, reason));
    // Juntos: dois avisos lentos não somam a espera da pessoa
    await Promise.all([
      !opened
        ? alertHuman()
        : !kept
          ? alertTicket(opened.number, opened.joined ? "resposta" : "novo", reason)
          : WAITS_TEAM.has(reason)
            ? alertHuman()
            : null,
      written && written.number !== opened?.number ? written.alert() : null,
    ]);
    let out = ticketing ? (blocked?.fallback ?? renderTemplate("passei_para_equipe", {})) : plain;
    if (opened) {
      const text = kept
        ? alreadyOpenText(opened.number)
        : opened.joined
          ? joinedText(opened.number)
          : openedText(opened.number, opened.title, opened.inApp);
      out = blocked ? `${blocked.lead} ${text}` : text;
    }
    // O próprio chamado já leva o link: não repete
    if (onlyInSystem !== undefined && onlyInSystem !== opened?.number) out = `${out}\n\n${onlyInSystemText(onlyInSystem)}`;
    await reply(out, kind);
    if (!ticketing || (WAITS_TEAM.has(reason) && !kept)) await waitForTeam();
  };

  // Antes de PARAR e do atendimento humano: o dono não perde os comandos por isso. Falha ao conferir = pessoa comum
  if (deps.owner && !media && (await deps.owner.matches(msg.phoneDigits).catch(() => false))) {
    const done = await deps.owner.run({ phone, text: msg.text, messageId: msg.externalId, history });
    if (done) {
      await reply(done.text, done.ai ? "ai" : "fixed", true);
      return { handled: true, reason: "owner" };
    }
  }

  // Última coisa que a pessoa recebeu: um aviso que pede resposta aponta de qual chamado
  const lastOut = rows.findLast((h) => h.role === "out");
  const question = lastOut?.kind === "notice" ? askedTicket(lastOut.text) : null;

  /** Resposta a um "Esperando você" entra no chamado (ou o encerra) pelo código, sem depender do modelo. */
  const answerWaiting = async (only?: number) => {
    if (!deps.tickets) return null;
    let answered: Awaited<ReturnType<TicketPort["answerWaiting"]>>;
    try {
      answered = await deps.tickets.answerWaiting(phone, incoming, now, only);
      // Com dois esperando, a fila pode apontar um do sistema que não é o do lembrete: vale o do lembrete
      if (only === undefined && question !== null && answered?.inApp && answered.number !== question) {
        answered = (await deps.tickets.answerWaiting(phone, incoming, now, question)) ?? answered;
      }
    } catch (e) {
      logTicketError(e);
      return null;
    }
    // "Deu certo" não precisa de ninguém
    if (answered && !answered.confirmed && !answered.inApp) await alertTicket(answered.number, "resposta", null);
    return answered;
  };

  /** O mesmo, fora do silêncio: a pessoa recebe a confirmação no lugar da resposta automática. */
  const acknowledgeWaiting = async (kind: OutKind = "fixed", only?: number) => {
    const answered = await answerWaiting(only);
    if (!answered) return false;
    if (!answered.inApp) {
      await reply(customerUpdateText(answered.number, answered.confirmed ? "confirmou" : "respondeu"), kind);
      return true;
    }
    // Só quem responde ao aviso daquele chamado recebe o link; senão a conversa segue, sem repeti-lo
    if (answered.number !== question) return false;
    await reply(onlyInSystemText(answered.number), kind);
    return true;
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
  // Com a IA ligada, "a tela não mostra nada" é um problema, não um pedido de vídeo
  if (deps.support && cmd?.kind === "video" && !namesVideo(msg.text)) cmd = null;
  // Resposta à pergunta "qual vídeo?": "agenda automática" sozinho já basta
  let answersWhichVideo = false;
  if (!media && !cmd && history.at(-1)?.text.endsWith(ASK_WHICH_VIDEO)) {
    const again = detectCommand(`video ${msg.text}`);
    if (again?.kind === "video" && again.video) {
      cmd = again;
      answersWhichVideo = true;
    }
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
    const answered = await answerWaiting();
    if ((!answered || answered.inApp) && !ownerIsTalking) await deps.notifyHuman(phone, msg.text, "esperando");
    return { handled: true, reason: "human" };
  }

  if (cmd) {
    if (cmd.kind === "human" || (cmd.kind === "menu" && cmd.option === 6)) {
      await handoff({ reason: "pediu_pessoa", title: null, summary: "", ticket: null }, HANDOFF_TEXT, "fixed");
      return { handled: true, reason: "command" };
    }
    // Número solto ou "a tela não mostra o botão" podem ser a resposta ao que a equipe perguntou. "menu", pedido de
    // vídeo e a resposta ao "qual vídeo?" não são
    const mayAnswerTeam =
      (cmd.kind === "menu" && /^\d+$/.test(normalize(msg.text))) ||
      (cmd.kind === "video" && !answersWhichVideo && !namesVideo(msg.text));
    if (mayAnswerTeam && (await acknowledgeWaiting())) return { handled: true, reason: "ticket" };
    if (cmd.kind === "video") {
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

  // "Deu certo" ao que a equipe perguntou encerra antes de qualquer chamada ao modelo, mesmo com o limite estourado
  const checked = lastOut?.kind === "notice" ? checkedTicket(lastOut.text) : null;
  if (checked !== null && saysItWorked(incoming.text) && (await acknowledgeWaiting("fixed", checked))) {
    return { handled: true, reason: "ticket" };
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
    const { output, updated, onlyInSystem, run } = await deps.support.run({ phone, text: msg.text, messageId: msg.externalId, history, ctx });
    // O agente pode ter descoberto o estúdio nesta mensagem (escolha ou código do e-mail)
    const tenantId = run?.tenantId ?? ctx.tenantId;
    // "Deu certo" não precisa de ninguém
    const written = updated && {
      ...updated,
      alert: async () => {
        if (updated.action === "confirmar") return;
        const before = tickets.find((t) => t.number === updated.number);
        await alertTicket(updated.number, before?.status === "resolved" ? "reaberto" : "resposta", before?.reason ?? null);
      },
    };
    const template = output.kind === "template" ? output.id : null;
    // A última coisa que a pessoa recebeu foi uma pergunta da equipe e o agente não gravou nada: o que ela escreveu
    // é a resposta, e isso não pode depender do modelo
    const asked = updated ? undefined : tickets.find((t) => t.number === question && t.status === "waiting");
    // Toda saída do agente custou uma chamada ao modelo: grava como `ai` para contar no limite do dia
    if (output.kind === "handoff") {
      const { reason, title, summary } = output;
      // Dúvida ou o mesmo motivo é a resposta à pergunta; dinheiro, cancelamento e afins são outro assunto.
      // Chamado aberto pelo app não tem motivo: nele, "algo quebrado" é o próprio assunto
      const answers = asked && (reason === "nao_sei" || reason === (asked.reason ?? "bug"));
      const ticket = output.ticket ?? (answers ? asked.number : null);
      const draft = { reason, title, summary, ticket, at: { ...ctx, tenantId } };
      await handoff(draft, toText(output), "ai", { written, onlyInSystem });
    } else if (ticketing && template === "codigo_bloqueado") {
      const draft: Draft = { reason: "nao_sei", title: "Confirmar a conta", summary: "", ticket: null, at: { ...ctx, tenantId } };
      const blocked = { lead: BLOCKED_TEXT, fallback: toText(output) };
      await handoff(draft, toText(output), "ai", { written, blocked, onlyInSystem });
    } else if (onlyInSystem !== undefined) {
      await written?.alert();
      // O texto do modelo não vale: ele não pode dizer que registrou
      await reply(onlyInSystemText(onlyInSystem), "ai");
    } else {
      await written?.alert();
      // Modelo fora do ar não pode perder a resposta a um "Esperando você". Já gravada pelo agente: nada a repetir
      if (template === "fallback_humano" && !updated && (await acknowledgeWaiting("ai", asked?.number))) return { handled: true, reason: "support" };
      let text = toText(output);
      if (asked?.inApp) {
        if (!text.includes(ticketLink(asked.number))) text = `${text}\n\n${onlyInSystemText(asked.number)}`;
      } else if (asked) await answerWaiting(asked.number);
      await reply(text, "ai", output.kind === "reply");
      // O texto diz que a equipe foi avisada. Sem silenciar: a próxima mensagem tenta de novo
      if (template && PROMISES_TEAM.has(template)) await deps.notifyHuman(phone, msg.text, "falha");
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
