import { addDays, todayStr, toInstant } from "@/lib/dates";
import type { MessageKey, MessageSettings } from "./core";
import { isOn } from "./center";
import {
  bookingText,
  cancelText,
  depositDueText,
  DEFAULT_BOOKING,
  DEFAULT_CANCEL,
  DEFAULT_DEPOSIT_DUE,
  DEFAULT_REMINDER,
  DEFAULT_RESCHEDULE,
  DEFAULT_SECOND,
  reminderText,
  replyText,
  rescheduleText,
  secondReminderText,
  type MessageData,
  type ReplyKind,
  type SalonMessageOpts,
} from "./text";

// Prévia com um horário de exemplo: amanhã (no fuso do estúdio) às 14:30, com um contato salvo do jeito que costuma vir
export const sampleNow = new Date();
export const SAMPLE: MessageData = {
  client: "Maria Silva Cliente",
  service: "Alongamento",
  startsAt: toInstant(addDays(todayStr(sampleNow), 1), "14:30"),
  priceCents: 12000,
};
/** Sinal de exemplo (30% de R$ 120) e o link como aparece na prévia: o de verdade nasce a cada envio. */
export const SAMPLE_DEPOSIT = { cents: 3600, payUrl: "(link do pagamento)" };

export function templateOf(key: MessageKey, s: MessageSettings): string | null {
  return {
    booking: s.bookingTemplate,
    first: s.reminderTemplate,
    second: s.secondTemplate,
    deposit: s.depositTemplate,
    reschedule: s.rescheduleTemplate,
    cancel: s.cancelTemplate,
    replies: null,
  }[key];
}

export function fallbackOf(key: MessageKey): string {
  return {
    booking: DEFAULT_BOOKING,
    first: DEFAULT_REMINDER,
    second: DEFAULT_SECOND,
    deposit: DEFAULT_DEPOSIT_DUE,
    reschedule: DEFAULT_RESCHEDULE,
    cancel: DEFAULT_CANCEL,
    replies: "",
  }[key];
}

export function previewFor(key: MessageKey, template: string, salon: SalonMessageOpts, confirmed: boolean): string {
  const o = { ...salon, template };
  switch (key) {
    case "booking":
      return bookingText(SAMPLE, sampleNow, o);
    case "first":
      return reminderText(SAMPLE, sampleNow, o, confirmed);
    case "second":
      return secondReminderText(SAMPLE, sampleNow, o, confirmed);
    case "deposit":
      return depositDueText({ ...SAMPLE, deposit: SAMPLE_DEPOSIT }, sampleNow, o);
    case "reschedule":
      return rescheduleText(SAMPLE, sampleNow, o);
    case "cancel":
      return cancelText(SAMPLE, sampleNow, o);
    case "replies":
      return "";
  }
}

/** Partes que o app completa sozinho (não editáveis): aparecem na prévia com 🔒. */
export function lockedPart(key: MessageKey, confirmed: boolean): string | null {
  if (key === "first" || key === "second") {
    // Quem já confirmou recebe só o texto da dona, sem nada automático
    return confirmed ? null : "Pode me confirmar? + opções 1 Confirmado, 2 Reagendar, 3 Cancelar";
  }
  if (key === "deposit")
    return "Como pagar entra sozinho: link novo do Mercado Pago (Pix ou cartão) ou a sua chave Pix. Sem 1, 2 ou 3: quem confirma é o sinal";
  if (key === "booking") return "Sinal e Pix, recibo de pagamento e sessão do pacote entram sozinhos quando houver";
  if (key === "reschedule") return "“O que você já pagou continua valendo” entra sozinho quando houver pagamento";
  if (key === "cancel") return "A linha do crédito entra sozinha quando o que ele pagou vira crédito";
  return null;
}

/** O que está no editor agora (ainda sem salvar): o celular mostra isso no balão da mensagem aberta. */
export type MessageDraft = {
  key: MessageKey;
  on: boolean;
  preview: string;
  tab: ReplyKind;
  confirmed: boolean;
  /** Avisos no desktop: a resposta da aba aberta, editada no mesmo editor ("" = respostas desligadas) */
  reply?: string;
};

export type ChatItem =
  | { kind: "day"; text: string }
  | { kind: "in"; text: string }
  | { kind: "out"; key: MessageKey; text: string; current: boolean; off: boolean };

const REPLY_NUMBER: Record<ReplyKind, string> = { confirm: "1", reschedule: "2", cancel: "3" };

/**
 * Conversa no WhatsApp do jeito que a cliente recebe, para o celular ao lado do editor (desktop).
 * A mensagem aberta usa o rascunho do editor e fica marcada (`current`); as outras usam o texto salvo e só
 * aparecem se estiverem ativas. Remarcação e cancelamento são caminhos à parte: mostram só o agendamento antes.
 */
export function phoneConversation(
  selected: MessageKey | null,
  s: MessageSettings,
  salon: SalonMessageOpts,
  draft: MessageDraft | null,
): ChatItem[] {
  const live = draft && draft.key === selected ? draft : null;
  const out = (key: MessageKey, confirmed: boolean, replyKind: ReplyKind = "confirm"): ChatItem | null => {
    const current = key === selected;
    if (current && live) return { kind: "out", key, text: live.preview, current, off: !live.on };
    const on = isOn(key, s);
    if (!on && !current) return null;
    const text =
      key === "replies"
        ? replyText(replyKind, SAMPLE, sampleNow, {
            ...salon,
            replies: {
              confirm: s.replyConfirm ?? undefined,
              reschedule: s.replyReschedule ?? undefined,
              cancel: s.replyCancel ?? undefined,
            },
          })
        : previewFor(key, templateOf(key, s) ?? fallbackOf(key), salon, confirmed);
    return { kind: "out", key, text, current, off: !on };
  };
  const confirmedDraft = live?.confirmed ?? false;
  // Aviso aberto no desktop: o que ela responde segue a aba aberta, com o texto da resposta em edição
  const answer = (): (ChatItem | null)[] => {
    const tab = live?.tab ?? "confirm";
    const reply: ChatItem | null =
      live?.reply !== undefined
        ? live.reply
          ? { kind: "out", key: "replies", text: live.reply, current: false, off: false }
          : null
        : out("replies", false, tab);
    return [{ kind: "in", text: REPLY_NUMBER[tab] }, reply];
  };
  const items: (ChatItem | null)[] = [{ kind: "day", text: "Ao agendar" }, out("booking", false)];
  const firstDay: ChatItem = { kind: "day", text: `${s.hours} h antes` };
  const secondDay: ChatItem = { kind: "day", text: `${s.secondHours ?? 3} h antes` };

  if (selected === "deposit") {
    // Sinal pedido ao agendar: a mensagem de agendamento já traz o sinal; nos avisos vai a cobrança
    const booking: ChatItem | null = isOn("booking", s)
      ? {
          kind: "out",
          key: "booking",
          text: bookingText({ ...SAMPLE, deposit: SAMPLE_DEPOSIT }, sampleNow, {
            ...salon,
            template: s.bookingTemplate,
          }),
          current: false,
          off: false,
        }
      : null;
    items.splice(1, 1, booking);
    items.push({ kind: "day", text: `${s.first ? s.hours : (s.secondHours ?? 3)} h antes` }, out("deposit", false));
  } else if (selected === "reschedule" || selected === "cancel") {
    items.push({ kind: "day", text: selected === "reschedule" ? "Quando você remarca" : "Quando você cancela" });
    items.push(out(selected, false));
  } else if (selected === "replies") {
    const tab = live?.tab ?? "confirm";
    items.push(firstDay, out("first", false), { kind: "in", text: REPLY_NUMBER[tab] }, out("replies", false, tab));
  } else if (selected === "first" && confirmedDraft) {
    // "Já confirmou": o aviso sai só com o texto, sem as opções
    items.push(firstDay, out("first", true));
  } else if (selected === "first") {
    items.push(firstDay, out("first", false), ...answer());
  } else if (selected === "second" && !confirmedDraft) {
    items.push(firstDay, out("first", false), secondDay, out("second", false), ...answer());
  } else {
    items.push(
      firstDay,
      out("first", false),
      { kind: "in", text: "1" },
      out("replies", false),
      secondDay,
      out("second", true),
    );
  }

  const clean = items.filter((i): i is ChatItem => i !== null);
  // Um dia sem mensagem depois (aviso desligado) some
  return clean.filter((i, n) => i.kind !== "day" || (clean[n + 1] !== undefined && clean[n + 1].kind !== "day"));
}
