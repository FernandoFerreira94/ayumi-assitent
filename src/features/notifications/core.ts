import type { IconName } from "@/components/ui/Icon";
import { changeText, type NetChange } from "@/features/appointment-history/changes";
import type { ChangeGroup } from "@/features/appointment-history/store";
import { keepSlotTogether } from "@/features/appointment-history/text";
import { holidayDay } from "@/features/owner-notices/texts";
import { firstName } from "@/lib/names";
import type { ShareStatus } from "@/features/contacts/share-rules";
import { dayLabel } from "./dia";
import { formatTime, todayStr } from "@/lib/dates";
import { OPEN_STAGES, type OfferStage } from "@/features/waitlist/answer-rules";
import { openingLabel, openingPhrase, type WaitlistOpening } from "@/features/waitlist/rules";

/**
 * Cor do aviso, sempre junto de um ícone e do texto (a cor nunca é a única pista):
 * danger = algo parou de funcionar; warning = precisa de ação; success = deu certo; info = rotina da agenda.
 */
export type AvisoTone = "danger" | "warning" | "success" | "info";

export type Aviso = {
  /** Fixo por tipo; nas mensagens novas, `message-<cliente>`. */
  id:
    | "whatsapp"
    | "google"
    | "to-close"
    | "to-confirm"
    | "unsynced"
    | "to-reschedule"
    | "to-cancel"
    | `message-${string}`
    | `noreply-${string}`
    | `birthday-${string}`
    | `waitlist-${string}`
    | `holiday-${string}`
    | `public-${string}`
    | `joined-${string}`
    | `agenda-${string}`
    | `close-${string}`
    | "share-request";
  title: string;
  hint: string;
  href: string;
  icon: IconName;
  tone: AvisoTone;
  /** Aviso de uma cliente: a linha mostra o avatar com as iniciais (cor fixa por cliente) no lugar do quadradinho. */
  client?: { id: string; name: string };
  /** Quando aconteceu (ISO), se a fonte sabe. Estado do app (WhatsApp caiu) e vaga que abriu não têm. */
  at?: string;
  /** O horário de que o aviso fala (não respondeu, marcou pelo link, mudaram a agenda): o card aberto busca o detalhe. */
  appointmentId?: string;
  /** Resposta do cliente: decide as ações do card. */
  intent?: Intent;
  /** Agendamento do link que espera o ok da dona: a linha ganha "Aprovar" e "Recusar". */
  approval?: { appointmentId: string };
  /** Horário aberto para a lista de espera: a linha ganha "Chamar" (conversa da 1ª da fila) e "Agendar" (já preenchido). */
  waitlist?: {
    entryId: string;
    clientId: string;
    date: string;
    time: string;
    serviceIds: string[];
    /** Convite pronto para a conversa; a dona edita e envia ela mesma. */
    chatText: string;
    /** Quem está na fila para esse horário, a mais antiga primeiro (a folha "Oferecer a vaga" lista todas). */
    entries: { id: string; clientId: string; clientName: string; days: number; chatText: string }[];
    /** Oferta pelo WhatsApp da 1ª da fila, quando já houve uma (etapa e quando foi a pergunta, ISO). */
    offer?: { stage: OfferStage; at: string } | null;
  };
};

type Inputs = {
  /** "unavailable" = não deu para consultar a Evolution; não vira aviso para não alarmar à toa. */
  whatsapp: "open" | "other" | "unavailable";
  google: boolean;
};

/** Só quando a fonte traz o momento. */
const quando = (at?: Date | null) => (at ? { at: at.toISOString() } : {});

/** Avisos do app sobre integrações que precisam de atenção da dona do estúdio. */
export function buildAvisos({ whatsapp, google }: Inputs): Aviso[] {
  const avisos: Aviso[] = [];
  if (whatsapp === "other") {
    avisos.push({
      id: "whatsapp",
      title: "WhatsApp desconectado",
      hint: "Os lembretes aos clientes não saem até conectar de novo.",
      href: "/ajustes/whatsapp",
      icon: "wifiOff",
      tone: "danger",
    });
  }
  if (!google) {
    avisos.push({
      id: "google",
      title: "Google Agenda não conectado",
      hint: "Os agendamentos não aparecem no seu calendário.",
      href: "/ajustes/calendarios",
      icon: "google",
      tone: "warning",
    });
  }
  return avisos;
}

/** Feriado em 7 dias, ainda como folga e sem resposta. */
export function holidayAvisos(rows: { noticeId: string; date: string }[]): Aviso[] {
  return rows.map((r) => ({
    id: `holiday-${r.date}` as const,
    title: `${holidayDay(r.date)}, é feriado`,
    hint: "Está como folga. Manter ou abrir?",
    href: `/agenda?aviso=${r.noticeId}`,
    icon: "calendar",
    tone: "warning",
  }));
}

/** Profissional: a dona pediu os clientes dela e o pedido espera resposta. */
export function shareAvisos(status: ShareStatus): Aviso[] {
  if (status !== "requested") return [];
  return [
    {
      id: "share-request",
      title: "O salão pediu seus clientes",
      hint: "Toque para escolher ou recusar",
      href: "/clientes?trazer=1",
      icon: "users",
      tone: "warning",
    },
  ];
}

/** Dona e gerente: alguém aceitou o convite nas últimas 72 h (o push avisa na hora; o sino guarda o aviso). */
export function joinedAvisos(rows: { id: string; name: string; usedAt: Date }[], now: Date): Aviso[] {
  const since = now.getTime() - 72 * 3_600_000;
  return rows
    .filter((r) => r.usedAt.getTime() > since)
    .map((r) => ({
      id: `joined-${r.id}` as const,
      title: `${firstName(r.name)} entrou na equipe`,
      hint: "Toque para ver a equipe",
      href: "/equipe",
      icon: "users",
      tone: "success",
      ...quando(r.usedAt),
    }));
}

type UnreadSummary = {
  clientId: string;
  clientName: string;
  count: number;
  lastBody: string;
  lastIntent: "confirm" | "cancel" | "reschedule" | null;
  followUp?: boolean;
  lastAt?: Date;
};

type Intent = NonNullable<UnreadSummary["lastIntent"]>;

/** Confirmou = verde; cancelar = vermelho; remarcar = âmbar. */
const INTENT_LOOK = {
  confirm: { icon: "checkCircle", tone: "success" },
  cancel: { icon: "userX", tone: "danger" },
  reschedule: { icon: "reschedule", tone: "warning" },
} as const satisfies Record<Intent, { icon: IconName; tone: AvisoTone }>;

/** Abre a conversa com a cliente por cima da tela atual (ver messaging/ConversationHost). */
export const conversationHref = (clientId: string) => `?conversa=${clientId}`;

/**
 * Uma linha por cliente que respondeu ao aviso e a dona ainda não abriu a conversa: só confirmou, quer cancelar
 * ou quer remarcar. Mensagem solta não vira aviso (a conversa continua guardada).
 */
export function messageAvisos(unread: UnreadSummary[]): Aviso[] {
  return unread
    .filter((u): u is UnreadSummary & { lastIntent: Intent } => u.lastIntent !== null)
    .map((u) => {
      const first = u.clientName.trim().split(/\s+/)[0];
      // Confirmou e depois escreveu outra coisa: o título não pode esconder o que veio por último
      const wroteMore = u.lastIntent === "confirm" && !!u.followUp;
      const what = wroteMore
        ? "confirmou e escreveu de novo"
        : u.lastIntent === "confirm"
          ? "confirmou o horário"
          : u.lastIntent === "cancel"
            ? "quer cancelar o horário"
            : "quer remarcar";
      return {
        id: `message-${u.clientId}` as const,
        title: `${first} ${what}`,
        hint:
          u.count > 1 ? `${u.count} mensagens novas · “${u.lastBody.slice(0, 60)}”` : `“${u.lastBody.slice(0, 80)}”`,
        href: conversationHref(u.clientId),
        ...INTENT_LOOK[u.lastIntent],
        ...(wroteMore ? { icon: "message" as const, tone: "warning" as const } : {}),
        intent: u.lastIntent,
        client: { id: u.clientId, name: u.clientName },
        ...quando(u.lastAt),
      };
    });
}

const capital = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Quem não respondeu aos avisos (marcado pelo worker junto da notificação no celular). */
export function noReplyAvisos(
  rows: { id: string; clientId: string; clientName: string; time: string; startsAt: Date; noReplyAt?: Date | null }[],
  now: Date = new Date(),
): Aviso[] {
  return rows.map((r) => ({
    id: `noreply-${r.id}` as const,
    title: `${r.clientName.trim().split(/\s+/)[0]} não respondeu`,
    hint: `${capital(dayLabel(todayStr(r.startsAt), now))} às ${r.time}. Falta confirmar.`,
    appointmentId: r.id,
    href: conversationHref(r.clientId),
    icon: "message",
    tone: "warning",
    client: { id: r.clientId, name: r.clientName },
    ...quando(r.noReplyAt),
  }));
}

/** Parabéns automático de hoje que não saiu: a dona abre a conversa e manda o parabéns na mão. */
export function birthdayFailAvisos(rows: { id: string; clientId: string; clientName: string; at?: Date }[]): Aviso[] {
  return rows.map((r) => ({
    id: `birthday-${r.id}` as const,
    title: `Não consegui mandar parabéns para ${r.clientName.trim().split(/\s+/)[0]}`,
    hint: "O WhatsApp não enviou. Toque para abrir a conversa e mandar o parabéns.",
    href: conversationHref(r.clientId),
    icon: "message",
    tone: "warning",
    client: { id: r.clientId, name: r.clientName },
    ...quando(r.at),
  }));
}

/** Quem quer o horário: uma pessoa por extenso, até três pelo nome, daí em diante as duas primeiras e "e mais N". */
function whoWants(names: string[]): string {
  if (names.length === 1) return `${names[0]} quer esse horário`;
  const list = names.length <= 3 ? names.join(", ") : `${names.slice(0, 2).join(", ")} e mais ${names.length - 2}`;
  return `${names.length} pessoas querem: ${list}`;
}

/** Chave da oferta de uma entrada para um horário (como a tabela `waitlist_offers`). */
export const offerKey = (entryId: string, slotStart: Date) => `${entryId}|${slotStart.toISOString()}`;

const DAY_MS = 86_400_000;

/** "há 3 min", "há 2 h", "há 4 d": quando foi (nunca negativo). */
export function agoText(at: string, now: Date): string {
  const min = Math.max(0, Math.floor((now.getTime() - new Date(at).getTime()) / 60_000));
  if (min < 1) return "agora há pouco";
  if (min < 60) return `há ${min} min`;
  if (min < 1440) return `há ${Math.floor(min / 60)} h`;
  return `há ${Math.floor(min / 1440)} d`;
}

/**
 * Uma linha por horário que abriu e serve para alguém da lista de espera.
 * `offers` traz a oferta mais recente (que não seja só o aviso antigo) da 1ª da fila, por `offerKey`:
 * enquanto ela espera resposta, a linha diz "Oferta enviada há X min".
 */
export function waitlistAvisos(
  rows: WaitlistOpening[],
  offers: ReadonlyMap<string, { stage: OfferStage; at: string }> = new Map(),
  now: Date = new Date(),
): Aviso[] {
  return rows.map((r) => {
    const first = r.entries[0];
    const offer = offers.get(offerKey(first.id, r.slotStart)) ?? null;
    const waiting = offer !== null && OPEN_STAGES.includes(offer.stage);
    const chatFor = (name: string) =>
      `Oi, ${firstName(name)}! Abriu um horário ${openingPhrase(r.date, r.time)} para ${r.serviceName}. Quer que eu reserve para você?`;
    return {
      id: `waitlist-${r.slotStart.toISOString()}-${r.serviceIds.join(",")}` as const,
      title: `Abriu ${openingLabel(r.date, r.time)}`,
      hint: waiting ? `Oferta enviada ${agoText(offer.at, now)} · ${firstName(first.clientName)}` : whoWants(r.entries.map((e) => firstName(e.clientName))),
      href: "/calendario",
      icon: "clock",
      tone: "info",
      client: { id: first.clientId, name: first.clientName },
      waitlist: {
        entryId: first.id,
        clientId: first.clientId,
        date: r.date,
        time: r.time,
        serviceIds: r.serviceIds,
        chatText: chatFor(first.clientName),
        entries: r.entries.map((e) => ({
          id: e.id,
          clientId: e.clientId,
          clientName: e.clientName,
          days: e.createdAt ? Math.max(0, Math.floor((now.getTime() - e.createdAt.getTime()) / DAY_MS)) : 0,
          chatText: chatFor(e.clientName),
        })),
        offer,
      },
    };
  });
}

/** Já passou e ninguém fechou: um por atendimento. Só na conversa; o sino fica com a resposta do cliente. */
export function fecharAvisos(rows: { id: string; clientId: string; clientName: string; startsAt: Date; endsAt: Date }[], now: Date): Aviso[] {
  return rows.map((r) => ({
    id: `close-${r.id}` as const,
    title: `Fechar o horário de ${firstName(r.clientName)}`,
    hint: `${capital(dayLabel(todayStr(r.startsAt), now))} às ${formatTime(r.startsAt)}. Já passou.`,
    appointmentId: r.id,
    href: "/pendencias",
    icon: "checkCircle",
    tone: "info",
    client: { id: r.clientId, name: r.clientName },
    ...quando(r.endsAt),
  }));
}

const atendimentos = (n: number) => (n === 1 ? "1 atendimento" : `${n} atendimentos`);

/** Uma linha por tipo de pendência, só para os tipos que têm algo a resolver. */
export function pendenciaAvisos(counts: {
  toClose: number;
  toConfirm: number;
  unsynced: number;
  toReschedule: number;
  /** Dos pedidos em aberto, os que são de cancelar (contados à parte de `toReschedule`) */
  toCancel?: number;
}): Aviso[] {
  const avisos: Aviso[] = [];
  if (counts.toCancel) {
    avisos.push({
      id: "to-cancel",
      title: counts.toCancel === 1 ? "1 cliente quer cancelar" : `${counts.toCancel} clientes querem cancelar`,
      hint: "Pediram para cancelar. Confirme ou combine outro horário pela conversa.",
      href: "/pendencias",
      icon: "userX",
      tone: "warning",
    });
  }
  if (counts.toReschedule > 0) {
    avisos.push({
      id: "to-reschedule",
      title: counts.toReschedule === 1 ? "1 cliente quer remarcar" : `${counts.toReschedule} clientes querem remarcar`,
      hint: "Pediram para cancelar ou remarcar. Combine o melhor horário pela conversa.",
      href: "/pendencias",
      icon: "reschedule",
      tone: "warning",
    });
  }
  if (counts.toClose > 0) {
    avisos.push({
      id: "to-close",
      title: `${atendimentos(counts.toClose)} para fechar`,
      hint: "Já passaram: marque como concluído ou falta.",
      href: "/pendencias",
      icon: "checkCircle",
      tone: "info",
    });
  }
  if (counts.toConfirm > 0) {
    avisos.push({
      id: "to-confirm",
      title: `${atendimentos(counts.toConfirm)} sem confirmação`,
      hint: "O cliente ainda não confirmou o horário.",
      href: "/pendencias",
      icon: "clock",
      tone: "warning",
    });
  }
  if (counts.unsynced > 0) {
    avisos.push({
      id: "unsynced",
      title: `${atendimentos(counts.unsynced)} fora do Google Agenda`,
      hint: "Toque para tentar enviar de novo.",
      href: "/pendencias",
      icon: "refresh",
      tone: "warning",
    });
  }
  return avisos;
}

/** Cores do avatar das clientes (as mesmas dos serviços): sempre a mesma cor para a mesma cliente. */
export const AVATAR_COLORS = ["lav", "rosa", "mel", "verde", "lilas", "azul"] as const;

export function avatarColor(clientId: string): (typeof AVATAR_COLORS)[number] {
  let h = 0;
  for (const ch of clientId) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_COLORS[h % AVATAR_COLORS.length]!;
}

const WEEKDAY = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" });
const HM = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", hour: "numeric", minute: "2-digit", hourCycle: "h23" });

/** "Novo agendamento pelo link: Ana, quinta 14h" (14h30 quando não é hora cheia). */
export function publicBookingText(clientName: string, startsAt: Date): string {
  const day = WEEKDAY.format(startsAt).replace("-feira", "");
  const [h, m] = HM.format(startsAt).split(":");
  return `Novo agendamento pelo link: ${firstName(clientName)}, ${day} ${Number(h)}h${m === "00" ? "" : m}`;
}

/** "Pedido pelo link: Ana, quinta 14h" (o horário só vale depois do ok da dona). */
export function publicBookingAwaitingText(clientName: string, startsAt: Date): string {
  return publicBookingText(clientName, startsAt).replace("Novo agendamento pelo link", "Pedido pelo link");
}

/** "Aguardando pagamento: Ana, quinta 14h" (reserva do pagar-agora, 30 min). */
export function publicBookingHoldText(clientName: string, startsAt: Date): string {
  return publicBookingText(clientName, startsAt).replace("Novo agendamento pelo link", "Aguardando pagamento");
}

/** Para onde o aviso leva (push e sino): a agenda no dia do horário. */
export const publicBookingUrl = (startsAt: Date) =>
  `/agenda?d=${new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(startsAt)}`;

/** Quem marcou pelo link público: uma linha por agendamento. Esperando o ok da dona vira aviso de ação (Aprovar/Recusar). */
export function publicBookingAvisos(
  rows: { id: string; clientId: string; clientName: string; startsAt: Date; awaitingOwner?: boolean; holdUntil?: Date | null; via?: string | null; createdAt?: Date }[],
  now: Date = new Date(),
): Aviso[] {
  return rows.map((r) => {
    const holding = !r.awaitingOwner && !!r.holdUntil && r.holdUntil > now;
    const title = r.awaitingOwner
      ? publicBookingAwaitingText(r.clientName, r.startsAt)
      : holding
        ? publicBookingHoldText(r.clientName, r.startsAt)
        : publicBookingText(r.clientName, r.startsAt);
    const byAi = r.via === "ai";
    return {
    id: `public-${r.id}` as const,
    title: byAi ? title.replace("pelo link", "pela IA") : title,
    hint: r.awaitingOwner
      ? "Só fica confirmado quando você aprovar."
      : holding
        ? "Reservado por 30 min. Libera sozinho se não pagar."
        : `Marcou ${byAi ? "pela IA" : "pelo link"}.`,
    href: publicBookingUrl(r.startsAt),
    icon: "calendar",
    tone: r.awaitingOwner || holding ? "warning" : "success",
    client: { id: r.clientId, name: r.clientName },
    appointmentId: r.id,
    ...quando(r.createdAt),
    ...(r.awaitingOwner ? { approval: { appointmentId: r.id } } : {}),
    };
  });
}

const CHANGE_ICON = { added: "calendar", moved: "reschedule", removed: "userX" } as const satisfies Record<
  NetChange["effect"],
  IconName
>;

/** Para onde o aviso de mudança leva: o dia novo ou, para quem perdeu o horário, o dia em que ele estava. */
export const agendaChangeUrl = (net: NetChange) => publicBookingUrl(net.to ?? net.from ?? net.last.toStartsAt);

/** Teto de linhas de mudança de agenda no sino. */
const MAX_AGENDA_CHANGES = 10;

/**
 * Mudanças na agenda de quem atende, uma linha por horário. `items` já vem filtrado para quem olha
 * (o teto conta só o que a pessoa vê) e com a mais nova primeiro.
 */
export function agendaChangeAvisos(
  items: { group: ChangeGroup; net: NetChange }[],
  names: ReadonlyMap<string, string>,
): Aviso[] {
  return items.slice(0, MAX_AGENDA_CHANGES).map(({ group, net }) => {
    const { title, body } = changeText(net, firstName(group.client.name), names);
    return {
      // Com o id da mudança: o "já visto" do sino não esconde a mudança seguinte, que pode ter o mesmo título
      id: `agenda-${group.appointmentId}-${net.last.id}` as const,
      title,
      hint: keepSlotTogether(body),
      href: agendaChangeUrl(net),
      icon: CHANGE_ICON[net.effect],
      tone: "info",
      client: group.client,
      appointmentId: group.appointmentId,
      ...quando(net.last.createdAt),
    };
  });
}
