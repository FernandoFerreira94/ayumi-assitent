import type { MessagingPort } from "@/features/messaging/port";
import type { InboundText } from "@/features/messaging/replies";
import { asksForVideo, detectCommand, type Command } from "./commands";
import type { VideoKey } from "./knowledge";
import {
  ASK_TEXT,
  ASK_WHICH_VIDEO,
  DISCLAIMER,
  HANDOFF_TEXT,
  NO_VIDEO_TEXT,
  RESUMED_TEXT,
  STOPPED_TEXT,
  menuAnswer,
  menuText,
} from "./menu";
import type { AskBolha } from "./reply";
import type { BolhaStore, OutKind } from "./types";

/** Quanto tempo a Bolha fica calada depois de chamar uma pessoa. */
export const HUMAN_HOURS = 12;
/** Mensagens da conversa enviadas ao modelo. */
export const HISTORY_LIMIT = 10;

export type BolhaDeps = {
  store: BolhaStore;
  port: MessagingPort;
  ask: AskBolha;
  /** Avisa a equipe que alguém quer uma pessoa (ou escreveu durante o atendimento humano). */
  notifyHuman: (phone: string, text: string) => Promise<void>;
  /** URLs dos vídeos de demonstração; ausente = ainda não gravado. */
  videos: Partial<Record<VideoKey, string>>;
  limits: { perPhone: number; global: number };
  now: () => Date;
  /** Pausa de ritmo humano antes de cada envio (reduz risco de banimento do número). */
  pause: () => Promise<void>;
};

export type BolhaResult = {
  handled: boolean;
  reason: "dup" | "ignored" | "stopped" | "human" | "command" | "media" | "limit" | "ai" | "fallback";
};

const VIDEO_CAPTION: Record<VideoKey, string> = {
  simples: "Plano Simples em menos de 1 minuto 💜",
  agenda: "Agenda automática, em desenvolvimento: uma prévia do que vem por aí 💜",
  empresa: "Plano Empresa: o salão inteiro numa agenda 💜",
};

/**
 * Uma mensagem recebida no número da Bubbly. Ordem: duplicada → PARAR/VOLTAR → atendimento humano → comando →
 * mídia → limites → IA → menu. Erro de envio sobe para a rota responder 500 e a Evolution reenviar (o id impede
 * gravar duas vezes, mas a resposta já enviada pode repetir: custo aceito, é raro).
 */
export async function handleBolha(msg: InboundText, deps: BolhaDeps): Promise<BolhaResult> {
  if (msg.fromMe || !msg.phoneDigits) return { handled: false, reason: "ignored" };
  const now = deps.now();
  const phone = `+${msg.phoneDigits}`;
  const media = msg.media === true || !!msg.attachment;

  const history = await deps.store.history(phone, HISTORY_LIMIT);
  const saved = await deps.store.saveIncoming(
    { id: msg.externalId, phone, text: msg.text, kind: media ? "media" : "text" },
    now,
  );
  if (!saved.inserted) return { handled: false, reason: "dup" };
  const { contact } = saved;
  let first = saved.isNew;

  const reply = async (text: string, kind: OutKind) => {
    const out = first ? `${DISCLAIMER}\n\n${text}` : text;
    first = false;
    await deps.pause();
    await deps.port.sendText(phone, out);
    await deps.store.saveOutgoing({ phone, text: out, kind }, now);
  };

  const handoff = async () => {
    await deps.store.setHumanUntil(phone, new Date(now.getTime() + HUMAN_HOURS * 3600_000));
    await deps.notifyHuman(phone, msg.text);
  };

  const sendVideo = async (video: VideoKey) => {
    const url = deps.videos[video];
    if (!url || !deps.port.sendVideo) return reply(NO_VIDEO_TEXT, "fixed");
    if (first) await reply(DISCLAIMER, "fixed");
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
    await deps.notifyHuman(phone, msg.text);
    return { handled: true, reason: "human" };
  }

  if (cmd) {
    if (cmd.kind === "human" || (cmd.kind === "menu" && cmd.option === 6)) {
      await reply(HANDOFF_TEXT, "fixed");
      await handoff();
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
    await reply(ASK_TEXT, "fixed");
    return { handled: true, reason: "media" };
  }

  const [mine, all] = await Promise.all([deps.store.aiCountToday(phone, now), deps.store.aiCountToday(null, now)]);
  if (mine >= deps.limits.perPhone || all >= deps.limits.global) {
    await reply(menuText(), "menu");
    return { handled: true, reason: "limit" };
  }

  const out = await deps.ask(history, msg.text);
  if (!out) {
    await reply(menuText(), "menu");
    return { handled: true, reason: "fallback" };
  }
  await reply(out.text, "ai");
  // O modelo não decide sozinho mandar mídia: só se a pessoa pediu vídeo nesta mensagem
  if (out.video && asksForVideo(msg.text)) await sendVideo(out.video);
  if (out.handoff) await handoff();
  return { handled: true, reason: "ai" };
}
