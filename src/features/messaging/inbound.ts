import "server-only";
import { agentRuns } from "@/features/agenda-ia/access";
import { loadAgentConfig } from "@/features/agenda-ia/config";
import { answersProposal, enqueue, keepGuestMessage, noteOwnerWrote, standingAside } from "@/features/agenda-ia/inbox";
import { agentTakes } from "@/features/agenda-ia/route-rules";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { CLIENT_WHATSAPP } from "@/db/author";
import { appointments, clients, messages, tenants, professionals } from "@/db/schema";
import { sendToAll } from "@/features/push/core";
import type { PushPort } from "@/features/push/port";
import { appointmentRecipients } from "@/features/push/recipients";
import { appointmentRecipientsOf } from "@/features/push/recipients-server";
import { membersOf } from "@/features/team/membership";
import {
  ANSWER_WINDOW_HOURS,
  CORRECTION_HOURS,
  looksLikeAnswer,
  OWNER_QUIET_HOURS,
  planAiReply,
  type AiPlan,
  type AiVerdict,
} from "./ai-policy";
import type { MessagingPort } from "./port";
import { isQuietHour } from "@/features/reminders/quiet";
import { replyText } from "@/features/reminders/text";
import {
  isOptionReply,
  legacyOptions,
  OPT_IN_TEXT,
  OPT_OUT_TEXT,
  parseIntent,
  parseOptOut,
  phoneCandidates,
  type InboundText,
  type Intent,
} from "./replies";
import { currentIntent, pendingMarker, STATUS_FOR } from "./pending-rules";
import { recordMessage } from "./store";
import { looseRequestIntent } from "./loose-request";
import { recordUnclear } from "./unclear";
import { errCode } from "@/lib/log";
import { todayStr } from "@/lib/dates";
import { formatDatePref, parseDatePref, type DatePref } from "./date-pref";
import { answerOffer, offerBeatsReminder, openOfferFor } from "@/features/waitlist/answer";
import {
  answerRescheduleOffer,
  openRescheduleOfferFor,
  rescheduleOfferBeatsReminder,
} from "@/features/reschedule-offers/answer";
import { handleDepositProof, pendingDepositFor, type ProofDeps } from "@/features/deposit-proofs/core";

const GUESS_LABEL: Record<Intent, string> = {
  confirm: "confirmar",
  cancel: "cancelar",
  reschedule: "remarcar",
};

const firstName = (name: string) => name.trim().split(/\s+/)[0];

/**
 * Notificação no celular da dona. Só para o que ela pediu: confirmou, quer cancelar, quer remarcar (e quando a IA
 * passou a conversa, porque a cliente ouviu que a profissional responde). Mensagem solta não vira notificação.
 */
const pushTitle = (
  name: string,
  intent: Intent | null,
  guess: Intent | null,
  correction: boolean,
  handedOff: boolean,
  ambiguous = false,
) => {
  const first = firstName(name);
  if (correction && intent) return `${first} corrigiu a resposta: ${GUESS_LABEL[intent]}`;
  if (intent === "confirm") return `${first} confirmou o horário`;
  if (intent === "cancel") return `${first} quer cancelar`;
  if (intent === "reschedule") return `${first} quer remarcar`;
  if (guess === "cancel" || guess === "reschedule") return `${first} parece querer ${GUESS_LABEL[guess]}`;
  if (handedOff) return `${first} precisa de você na conversa`;
  if (ambiguous) return `${first} respondeu, mas tem mais de um horário em aberto: confira a conversa`;
  return null;
};

export type InboundDeps = {
  portFor: (tenantId: string) => Promise<MessagingPort | null>;
  push: PushPort | null;
  /** Modelo que entende mensagens que as regras simples não entenderam (opcional; sem ele, só avisa a dona) */
  classify?: (text: string, rules: string | null) => Promise<AiVerdict | null>;
  /** Modelo que lê o dia/horário pedido ao remarcar quando a regra não achou (opcional) */
  extractDate?: (text: string, today: string) => Promise<DatePref | null>;
  /** Comprovante do sinal: baixa a foto/PDF e lê com a IA (opcional; sem ele a foto segue como conversa) */
  proofs?: Pick<ProofDeps, "fetchMedia" | "read">;
  now?: Date;
};

export type InboundResult =
  | { handled: false; reason: "tenant" | "client" | "duplicate" | "staff" }
  | { handled: true; intent: Intent | null; appointmentId: string | null };

type Target = {
  id: string;
  handedOff: boolean;
  correction: boolean;
  status: string;
  /** Preenchido quando o pedido atual (`reschedule_requested`) é de cancelar */
  cancelAskedAt: Date | null;
  startsAt: Date;
  /** Quando saiu o último lembrete (ou quando a cliente respondeu, na correção) */
  since: Date;
  /** Profissional do atendimento: define quem recebe o push (ela e dona/admin) */
  professionalId: string;
  /**
   * Já pediu para remarcar ou cancelar (`reschedule_requested`) há até `ANSWER_WINDOW_HOURS`: a mensagem seguinte
   * costuma ser o dia ou horário de preferência, e isso é com a dona (sem IA, sem resposta automática)
   */
  followUp: boolean;
};

/**
 * Quando a pergunta de data saiu de fato: a resposta automática mais nova deste horário (à noite ela fica guardada e
 * sai às 6h), ou o próprio pedido (`reply_at`), o que vier depois.
 */
// Colunas com o nome da tabela por extenso: no select o drizzle tira o prefixo, e "id" cairia na subconsulta
const questionAt = sql<Date | null>`greatest("appointments"."reply_at", (select max(q.created_at) from ${messages} q
  where q.appointment_id = "appointments"."id" and q.direction = 'out' and q.kind = 'auto_reply'))`.mapWith(
  appointments.replyAt,
);

/** Pedido de remarcar/cancelar cuja pergunta saiu há até `ANSWER_WINDOW_HOURS`: a próxima mensagem é para a dona. */
const isRescheduleFollowUp = (status: string, askedAt: Date | null, now: Date) =>
  status === "reschedule_requested" &&
  !!askedAt &&
  now.getTime() - askedAt.getTime() <= ANSWER_WINDOW_HOURS * 3_600_000;

/** Folga para o eco do próprio lembrete, que pode chegar pelo webhook antes de ser gravado e virar "phone". */
const ECHO_GRACE_MS = 2 * 60_000;

/**
 * A mensagem "phone" é o eco de uma resposta automática nossa (mesmo texto, até `ECHO_GRACE_MS` de distância), não a
 * dona escrevendo. Usar só em consultas sobre `messages` sem apelido.
 */
const notEchoOfAutoReply = (clientId: string) =>
  sql`not exists (select 1 from ${messages} e where e.client_id = ${clientId} and e.direction = 'out'
    and e.kind in ('auto_reply', 'ai') and e.body = "messages"."body"
    and abs(extract(epoch from (e.created_at - "messages"."created_at"))) * 1000 <= ${ECHO_GRACE_MS})`;

/** A dona mandou mensagem (app ou celular) para a cliente depois de `since`. */
async function ownerWroteSince(tx: Tx, clientId: string, since: Date): Promise<boolean> {
  const [row] = await tx
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(
        eq(messages.clientId, clientId),
        eq(messages.direction, "out"),
        inArray(messages.kind, ["phone", "manual"]),
        gt(messages.createdAt, new Date(since.getTime() + ECHO_GRACE_MS)),
        notEchoOfAutoReply(clientId),
      ),
    )
    .limit(1);
  return !!row;
}

/**
 * A cliente respondeu citando uma mensagem. `null` = citou algo que não é pergunta de horário (confirmação do
 * agendamento, conversa com a dona, mensagem antiga) ou o horário já mudou/passou: é conversa, nada automático.
 * `undefined` = a mensagem citada não está na conversa (caímos na regra sem citação).
 */
/** Texto do último aviso (com opções) que saiu para este horário. */
async function lastReminderBody(tx: Tx, appointmentId: string): Promise<string | null> {
  const [m] = await tx
    .select({ body: messages.body })
    .from(messages)
    .where(and(eq(messages.appointmentId, appointmentId), eq(messages.direction, "out"), eq(messages.kind, "reminder")))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  return m?.body ?? null;
}

async function quotedAppointment(
  tx: Tx,
  clientId: string,
  quotedId: string,
  now: Date,
): Promise<Target | null | undefined> {
  const [q] = await tx
    .select({ kind: messages.kind, appointmentId: messages.appointmentId, at: messages.createdAt })
    .from(messages)
    .where(and(eq(messages.clientId, clientId), eq(messages.externalId, quotedId), eq(messages.direction, "out")))
    .limit(1);
  if (!q) return undefined;
  if (q.kind !== "reminder" || !q.appointmentId) return null;
  const [a] = await tx
    .select({
      id: appointments.id,
      handoff: appointments.aiHandoffAt,
      status: appointments.status,
      cancelAskedAt: appointments.cancelAskedAt,
      awaiting: appointments.awaitingOwner,
      startsAt: appointments.startsAt,
      reminderAt: appointments.reminderSentAt,
      replyAt: appointments.replyAt,
      professionalId: appointments.professionalId,
      askedAt: questionAt,
    })
    .from(appointments)
    .where(eq(appointments.id, q.appointmentId));
  // Remarcado depois do lembrete (lembrete zerado ou mais novo que a citação), passado ou fechado: não vale mais
  if (!a || a.startsAt <= now || !a.reminderAt || a.reminderAt > q.at) return null;
  // "Espera meu ok" do link: a dona ainda não aprovou, então a resposta da cliente não confirma nada
  if (a.awaiting) return null;
  if (!["pending_confirmation", "confirmed", "reschedule_requested"].includes(a.status)) return null;
  const correction = !!a.replyAt && a.replyAt >= new Date(now.getTime() - CORRECTION_HOURS * 3_600_000);
  const followUp = !!a.replyAt && isRescheduleFollowUp(a.status, a.askedAt, now);
  if (a.replyAt && !correction && !followUp) return null;
  return {
    id: a.id,
    handedOff: !!a.handoff,
    correction,
    status: a.status,
    cancelAskedAt: a.cancelAskedAt,
    startsAt: a.startsAt,
    since: a.replyAt ?? q.at,
    professionalId: a.professionalId,
    followUp,
  };
}

/**
 * Uma mensagem chegou pelo webhook. Liga ao estúdio (pelo `tenantId` que a rota já resolveu) e à cliente (pelo telefone),
 * guarda na conversa e, se havia lembrete esperando resposta (ou resposta recente que ela pode corrigir),
 * entende a mensagem: o número sozinho ("2") vale pela regra (avisos antigos com menu); o resto, com a IA ligada,
 * vai primeiro para o modelo, e as regras de palavras ("ok", "confirmo"...) ficam de reserva (IA desligada, falhou,
 * fora do limite ou sem certeza para aplicar). O que ninguém entende vai para a profissional (aviso a ela, nada para a cliente).
 * Webhook repetido não faz nada duas vezes.
 */
export async function handleInbound(msg: InboundText, deps: InboundDeps): Promise<InboundResult> {
  const now = deps.now ?? new Date();
  const [t] = await getDb()
    .select({
      id: tenants.id,
      aiEnabled: tenants.aiEnabled,
      aiRules: tenants.aiRules,
      name: tenants.name,
      fullName: tenants.clientNameFull,
      replyOn: tenants.replyNotice,
      replyConfirm: tenants.replyConfirmTemplate,
      replyReschedule: tenants.replyRescheduleTemplate,
      replyCancel: tenants.replyCancelTemplate,
      readOnlySince: tenants.readOnlySince,
      closedAt: tenants.closedAt,
    })
    .from(tenants)
    .where(eq(tenants.id, msg.tenantId));
  if (!t) return { handled: false, reason: "tenant" };
  // Conta só para consulta: nada de resposta automática, IA ou aviso (decisão 07/12)
  if (t.readOnlySince || t.closedAt) return { handled: false, reason: "tenant" };
  const tenantId = t.id;
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);
  // Agenda automática: desligada (ou erro ao ler), o caminho abaixo é o de sempre
  const agentOn = await agentRuns(tenantId, now);

  const step = await withTenant(tenantId, async (tx) => {
    // Número da equipe (0143) não vira conversa de cliente: não guarda, não chama a IA e não responde
    const [staff] = await tx
      .select({ id: professionals.id })
      .from(professionals)
      .where(and(eq(professionals.active, true), inArray(professionals.phoneE164, phoneCandidates(msg.phoneDigits))))
      .limit(1);
    if (staff) return { kind: "skip", reason: "staff" } as const;
    const found = await tx
      .select({ id: clients.id, name: clients.name, phone: clients.phoneE164 })
      .from(clients)
      .where(inArray(clients.phoneE164, phoneCandidates(msg.phoneDigits)))
      .limit(1);
    // Achada pelo telefone: aqui ele nunca é null (cliente sem telefone não manda nem recebe WhatsApp)
    const cli = found[0] as { id: string; name: string; phone: string } | undefined;
    // Número que não é cliente: não guarda nada (é conversa particular da dona)
    // Com a Agenda automática e "atender quem não está cadastrado" ligadas, a conversa fica por 30 dias
    if (!cli) {
      if (!agentOn || !(await loadAgentConfig(tx, tenantId)).guestsOn) return { kind: "skip", reason: "client" } as const;
      const phone = `+${msg.phoneDigits}`;
      if (msg.fromMe) {
        await noteOwnerWrote(tx, tenantId, phone, now, { externalId: msg.externalId, text: msg.text });
        return { kind: "done", intent: null, appointmentId: null } as const;
      }
      const conversationId = await enqueue(tx, tenantId, { phone, clientId: null, media: !!msg.media, now });
      const kept = await keepGuestMessage(tx, tenantId, conversationId, { direction: "in", body: msg.text, externalId: msg.externalId, now });
      return kept ? ({ kind: "done", intent: null, appointmentId: null } as const) : ({ kind: "skip", reason: "duplicate" } as const);
    }

    if (msg.fromMe) {
      // Eco do que o app mandou (mesmo id: some no conflito) ou a dona escrevendo pelo celular
      const id = await recordMessage(tx, tenantId, {
        clientId: cli.id,
        direction: "out",
        kind: "phone",
        body: msg.text,
        externalId: msg.externalId,
        createdAt: now,
      });
      return id
        ? ({ kind: "done", intent: null, appointmentId: null } as const)
        : ({ kind: "skip", reason: "duplicate" } as const);
    }

    const messageId = await recordMessage(tx, tenantId, {
      clientId: cli.id,
      direction: "in",
      kind: "client",
      body: msg.text,
      externalId: msg.externalId,
    });
    if (!messageId) return { kind: "skip", reason: "duplicate" } as const;

    // SAIR / VOLTAR: vale para qualquer mensagem, com ou sem lembrete esperando, e não passa pela IA
    const optOut = msg.media ? null : parseOptOut(msg.text);
    if (optOut) {
      const stop = optOut === "stop";
      const changed = await tx
        .update(clients)
        // SAIR também apaga a autorização de promoção; o VOLTAR religa só os avisos da agenda (a cliente autoriza de novo)
        .set(stop ? { optedOutAt: now, promoConsentAt: null, promoConsentSource: null } : { optedOutAt: null })
        .where(and(eq(clients.id, cli.id), stop ? isNull(clients.optedOutAt) : isNotNull(clients.optedOutAt)))
        .returning({ id: clients.id });
      return { kind: "optout", client: cli, ack: changed.length ? (stop ? OPT_OUT_TEXT : OPT_IN_TEXT) : null } as const;
    }

    // Foto/PDF de cliente com sinal pedido em aberto: é o comprovante (não passa pelas regras de resposta ao lembrete)
    if (msg.attachment && deps.proofs) {
      const appointmentId = await pendingDepositFor(tx, cli.id, now);
      if (appointmentId) return { kind: "proof", client: cli, messageId, appointmentId } as const;
    }

    // Oferta de vaga da lista de espera esperando resposta (a pergunta mais nova vence o lembrete; dona na conversa = conversa)
    const offer = await openOfferFor(tx, cli.id, msg.quotedId ?? null, now);
    if (
      offer &&
      !(await ownerWroteSince(tx, cli.id, offer.questionAt)) &&
      (await offerBeatsReminder(tx, cli.id, offer, msg.quotedId ?? null, now))
    )
      return { kind: "offer", client: cli, offer } as const;

    // Horários oferecidos pela profissional para remarcar: o número escolhe; outro texto é conversa com ela
    const rOffer = await openRescheduleOfferFor(tx, cli.id, msg.quotedId ?? null, now);
    if (
      rOffer &&
      !(await ownerWroteSince(tx, cli.id, rOffer.questionAt)) &&
      (await rescheduleOfferBeatsReminder(tx, cli.id, rOffer, msg.quotedId ?? null, now))
    ) {
      await tx.update(messages).set({ appointmentId: rOffer.appointmentId }).where(eq(messages.id, messageId));
      return { kind: "roffer", client: cli, offer: rOffer } as const;
    }

    /** A IA fica com esta mensagem? Se ficar, entra na fila dela e nada mais acontece aqui. */
    const takenByAgent = async (step: "loose" | "reply", intent: Intent | null, hasTarget: boolean, followUp: boolean, ambiguous: boolean) => {
      if (!agentOn) return false;
      const { levels, guestsOn } = await loadAgentConfig(tx, tenantId);
      if (!agentTakes({ on: true, known: true, guestsOn, step, intent, hasTarget, followUp, ambiguous, levels })) return false;
      if (await standingAside(tx, cli.id, cli.phone, now)) return false;
      await enqueue(tx, tenantId, { phone: cli.phone, clientId: cli.id, media: !!msg.media, now });
      return true;
    };

    if (agentOn && !msg.quotedId && (await answersProposal(tx, cli.id, cli.phone, now)) && !(await standingAside(tx, cli.id, cli.phone, now))) {
      await enqueue(tx, tenantId, { phone: cli.phone, clientId: cli.id, media: !!msg.media, now });
      return { kind: "done", intent: null, appointmentId: null } as const;
    }

    // Alvo da mensagem. Com citação, vale a mensagem citada: só um lembrete (ou pergunta do sistema) liga a resposta
    // a um agendamento; citar a confirmação ou uma conversa é falar com a dona. Sem citação: o lembrete que ainda
    // espera resposta, se for um só; se não há, a resposta dada há pouco (a cliente pode ter errado o número e corrigir)
    let target: Target | null = null;
    let ambiguous = false;
    const quoted = msg.quotedId ? await quotedAppointment(tx, cli.id, msg.quotedId, now) : undefined;
    if (quoted !== undefined) {
      if (quoted) target = quoted;
    } else {
      const opens = await tx
        .select({
          id: appointments.id,
          handoff: appointments.aiHandoffAt,
          status: appointments.status,
          startsAt: appointments.startsAt,
          reminderAt: appointments.reminderSentAt,
          nudgeAt: appointments.nudgeSentAt,
          professionalId: appointments.professionalId,
        })
        .from(appointments)
        .where(
          and(
            eq(appointments.clientId, cli.id),
            isNotNull(appointments.reminderSentAt),
            isNull(appointments.replyAt),
            eq(appointments.awaitingOwner, false),
            isNull(appointments.publicHoldUntil),
            inArray(appointments.status, ["pending_confirmation", "confirmed"]),
            gt(appointments.startsAt, now),
          ),
        )
        .orderBy(asc(appointments.startsAt))
        .limit(2);
      const open = opens[0];
      // Dois lembretes esperando resposta (dias diferentes): sem citação não dá para saber qual; a dona decide.
      // Vale só dentro da janela de resposta e se a dona não escreveu depois da pergunta mais nova
      if (opens.length > 1) {
        const latest = new Date(
          Math.max(...opens.map((o) => Math.max(o.reminderAt!.getTime(), o.nudgeAt?.getTime() ?? 0))),
        );
        ambiguous =
          now.getTime() - latest.getTime() <= ANSWER_WINDOW_HOURS * 3_600_000 &&
          !msg.media &&
          looksLikeAnswer(msg.text) &&
          !(await ownerWroteSince(tx, cli.id, latest));
      } else if (open)
        target = {
          id: open.id,
          handedOff: !!open.handoff,
          correction: false,
          status: open.status,
          // Só pendente ou confirmado: ainda não há pedido de cancelar
          cancelAskedAt: null,
          startsAt: open.startsAt,
          // O 2º lembrete reabre a pergunta: vale o mais recente dos dois
          since: open.nudgeAt && open.nudgeAt > open.reminderAt! ? open.nudgeAt : open.reminderAt!,
          professionalId: open.professionalId,
          followUp: false,
        };
      else {
        const [recent] = await tx
          .select({
            id: appointments.id,
            handoff: appointments.aiHandoffAt,
            status: appointments.status,
            cancelAskedAt: appointments.cancelAskedAt,
            startsAt: appointments.startsAt,
            replyAt: appointments.replyAt,
            professionalId: appointments.professionalId,
            askedAt: questionAt,
          })
          .from(appointments)
          .where(
            and(
              eq(appointments.clientId, cli.id),
              isNotNull(appointments.replyAt),
              // Correção (2 h) ou, depois de pedir para remarcar, o dia de preferência (12 h desde a pergunta de data)
              or(
                gte(appointments.replyAt, hoursAgo(CORRECTION_HOURS)),
                and(
                  eq(appointments.status, "reschedule_requested"),
                  sql`${questionAt} >= ${hoursAgo(ANSWER_WINDOW_HOURS).toISOString()}::timestamptz`,
                ),
              ),
              inArray(appointments.status, ["confirmed", "reschedule_requested"]),
              gt(appointments.startsAt, now),
            ),
          )
          .orderBy(desc(appointments.replyAt))
          .limit(1);
        const correction = !!recent && recent.replyAt! >= hoursAgo(CORRECTION_HOURS);
        const followUp = !!recent && isRescheduleFollowUp(recent.status, recent.askedAt, now);
        if (recent && (correction || followUp))
          target = {
            id: recent.id,
            handedOff: !!recent.handoff,
            correction,
            status: recent.status,
            cancelAskedAt: recent.cancelAskedAt,
            startsAt: recent.startsAt,
            since: recent.replyAt!,
            professionalId: recent.professionalId,
            followUp,
          };
      }
    }

    // A dona escreveu depois do lembrete (ou da resposta): o que a cliente manda agora responde a ela,
    // não ao lembrete. "2" para "quantas unhas?" não pode virar pedido de cancelar
    if (target && (await ownerWroteSince(tx, cli.id, target.since))) target = null;
    // Pergunta velha (mais de 12 h): a mensagem é conversa, não resposta (a janela do pedido de remarcar já foi vista)
    if (
      target &&
      !target.correction &&
      !target.followUp &&
      now.getTime() - target.since.getTime() > ANSWER_WINDOW_HOURS * 3_600_000
    )
      target = null;

    // Pedido solto (14/12): sem lembrete em aberto, a cliente escreveu que quer remarcar ou cancelar. Sem alvo a
    // mensagem seria só guardada e o 1º aviso sairia como se nada tivesse acontecido. Vale só com um único horário
    // futuro ainda sem aviso, sem a dona na conversa (12 h) e sem citação; o horário vira "quer remarcar" e os
    // avisos já pulam esse status. Nada é respondido à cliente.
    if (!target && !ambiguous && !msg.quotedId) {
      const looseIntent = looseRequestIntent(msg.text, !!msg.media);
      if (looseIntent) {
        const [{ owner }] = await tx
          .select({ owner: sql<number>`count(*)::int` })
          .from(messages)
          .where(
            and(
              eq(messages.clientId, cli.id),
              eq(messages.direction, "out"),
              inArray(messages.kind, ["phone", "manual"]),
              gte(messages.createdAt, hoursAgo(OWNER_QUIET_HOURS)),
              notEchoOfAutoReply(cli.id),
            ),
          );
        if (owner === 0) {
          const futures = await tx
            .select({ id: appointments.id, startsAt: appointments.startsAt })
            .from(appointments)
            .where(
              and(
                eq(appointments.clientId, cli.id),
                isNull(appointments.reminderSentAt),
                eq(appointments.awaitingOwner, false),
                isNull(appointments.publicHoldUntil),
                inArray(appointments.status, ["pending_confirmation", "confirmed"]),
                gt(appointments.startsAt, now),
              ),
            )
            .limit(2);
          if (futures.length === 1 && !(await takenByAgent("loose", looseIntent, false, false, false)))
            return {
              kind: "loose",
              client: cli,
              messageId,
              appointmentId: futures[0].id,
              startsAt: futures[0].startsAt,
              intent: looseIntent,
            } as const;
        }
      }
    }

    // Regras simples: de graça e previsíveis. Lista ou texto longo nunca é resposta. O número sozinho vale pela
    // regra (aviso antigo com menu), pela ordem do aviso que ela recebeu: antes de 30/11 era 2 Cancelar e 3 Reagendar
    const option = isOptionReply(msg.text);
    const legacy = target && option ? legacyOptions(await lastReminderBody(tx, target.id)) : false;
    let ruleIntent = target && !msg.media && looksLikeAnswer(msg.text) ? parseIntent(msg.text, legacy) : null;
    const byNumber = !!ruleIntent && option;
    // Depois de pedir para remarcar, a mensagem seguinte (o dia que ela quer) é com a dona. Até 2 h o número
    // ainda troca a resposta ("ops, é 1"), como na correção
    const followUp = !!target?.followUp && !(target.correction && byNumber);
    // Confirmou e mudou de ideia ("ops, preciso remarcar"): o aviso não tem mais menu, então o pedido claro em palavras
    // também troca a resposta. Só vira pedido para a dona, e só pela regra: a IA não relê conversa já respondida
    const changedMind =
      !!target?.correction && target.status === "confirmed" && (ruleIntent === "reschedule" || ruleIntent === "cancel");
    const byRuleOnly = byNumber || changedMind;
    // Fora isso, depois de respondido só o número troca a resposta; o resto é conversa
    if (target?.correction && !followUp && !byRuleOnly) {
      ruleIntent = null;
      target = null;
    }

    // A dona escreveu para a cliente nas últimas 12 h: a IA fica quieta e o pedido de remarcar não gera aviso
    let ownerWroteRecently = false;
    if (target && (followUp || (!byRuleOnly && t.aiEnabled))) {
      const since = target.since;
      const [{ owner }] = await tx
        .select({ owner: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            eq(messages.clientId, cli.id),
            eq(messages.direction, "out"),
            inArray(messages.kind, ["phone", "manual"]),
            gte(messages.createdAt, hoursAgo(OWNER_QUIET_HOURS)),
            // Continuação do pedido: o eco da nossa resposta automática (gravado como "phone") não é a dona
            ...(followUp
              ? [
                  or(lt(messages.createdAt, since), gt(messages.createdAt, new Date(since.getTime() + ECHO_GRACE_MS))),
                  notEchoOfAutoReply(cli.id),
                ]
              : []),
          ),
        );
      ownerWroteRecently = owner > 0;
    }

    // Ela já disse o dia: a pergunta de data guardada à noite não sai mais às 6h
    if (target && followUp)
      await tx
        .update(appointments)
        .set({ pendingReply: null })
        .where(and(eq(appointments.id, target.id), eq(appointments.pendingReply, pendingMarker("reschedule"))));

    // Contexto para a IA (ligada, e a mensagem não é o número de um aviso antigo nem a continuação de um pedido)
    let ai: { ownerWroteRecently: boolean; autoRepliesLast24h: number; answersSinceQuestion: number } | null = null;
    if (target && !followUp && !byRuleOnly && t.aiEnabled) {
      const [{ auto }] = await tx
        .select({ auto: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(
            eq(messages.clientId, cli.id),
            eq(messages.direction, "out"),
            eq(messages.kind, "auto_reply"),
            gte(messages.createdAt, hoursAgo(24)),
          ),
        );
      // Teto de custo: quantas mensagens a cliente já mandou desde a pergunta (esta inclusa)
      const [{ answers }] = await tx
        .select({ answers: sql<number>`count(*)::int` })
        .from(messages)
        .where(
          and(eq(messages.clientId, cli.id), eq(messages.direction, "in"), gte(messages.createdAt, target.since)),
        );
      ai = { ownerWroteRecently, autoRepliesLast24h: auto, answersSinceQuestion: Math.max(answers, 1) };
    }
    if (await takenByAgent("reply", ruleIntent, !!target, followUp, ambiguous))
      return { kind: "done", intent: null, appointmentId: null } as const;
    return {
      kind: "reply",
      client: cli,
      messageId,
      target,
      ruleIntent,
      byRuleOnly,
      followUp,
      ownerWroteRecently,
      ai,
      ambiguous,
    } as const;
  });

  if (step.kind === "skip") return { handled: false, reason: step.reason };
  if (step.kind === "loose") {
    const { appointmentId, startsAt, intent: asked, client: cli, messageId: mid } = step;
    const changed = await withTenant(tenantId, async (tx) => {
      await tx.update(messages).set({ intent: asked, appointmentId }).where(eq(messages.id, mid));
      return tx
        .update(appointments)
        // O pedido por mensagem substitui o que tenha vindo do link
        .set({
          status: "reschedule_requested",
          replyAt: now,
          cancelAskedAt: asked === "cancel" ? now : null,
          linkRequestAt: null,
          aiRequestAt: null,
        })
        .where(
          and(
            eq(appointments.id, appointmentId),
            eq(appointments.awaitingOwner, false),
            isNull(appointments.publicHoldUntil),
            isNull(appointments.reminderSentAt),
            sql`date_trunc('milliseconds', ${appointments.startsAt}) = ${startsAt.toISOString()}::timestamptz`,
            inArray(appointments.status, ["pending_confirmation", "confirmed"]),
          ),
        )
        .returning({ id: appointments.id, professionalId: appointments.professionalId });
    });
    if (!changed.length) return { handled: true, intent: null, appointmentId: null };
    if (deps.push) {
      const push = deps.push;
      const only = await appointmentRecipientsOf(tenantId, changed[0].professionalId);
      await withTenant(tenantId, (tx) =>
        sendToAll(
          tx,
          push,
          {
            title: pushTitle(cli.name, asked, null, false, false) ?? `${firstName(cli.name)} quer remarcar`,
            body: msg.text.slice(0, 140),
            url: `/agenda?conversa=${cli.id}`,
          },
          only,
        ),
      ).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "reply_push_failed", ...errCode(e) })));
    }
    return { handled: true, intent: asked, appointmentId };
  }
  if (step.kind === "done") return { handled: true, intent: null, appointmentId: null };
  if (step.kind === "proof") {
    // Fora da transação: baixar a imagem e a IA vão para a rede
    await handleDepositProof(
      {
        tenantId,
        client: step.client,
        appointmentId: step.appointmentId,
        messageId: step.messageId,
        // Evolution baixa pelo id da mensagem; a Meta, pelo id da mídia
        externalId: msg.attachment?.externalId ?? msg.externalId,
      },
      { ...deps.proofs!, port: await deps.portFor(tenantId).catch(() => null), push: deps.push, now },
    );
    return { handled: true, intent: null, appointmentId: step.appointmentId };
  }
  if (step.kind === "optout") {
    // Responde uma vez (só quando mudou), mesmo à noite: é a resposta a um pedido dela e, sem ela, a cliente
    // não sabe se o SAIR valeu. A escolha já está gravada
    if (step.ack) await sendAutoReply(deps, tenantId, step.client, null, step.ack);
    return { handled: true, intent: null, appointmentId: null };
  }

  if (step.kind === "roffer") {
    await answerRescheduleOffer({ tenantId, client: step.client, offer: step.offer, text: msg.text }, { ...deps, now });
    return { handled: true, intent: null, appointmentId: null };
  }

  if (step.kind === "offer") {
    // Fora da transação: o modelo, o WhatsApp e o agendamento vão para a rede
    await answerOffer(
      {
        tenantId,
        client: step.client,
        offer: step.offer,
        text: msg.text,
        media: !!msg.media,
        aiEnabled: t.aiEnabled,
        aiRules: t.aiRules,
      },
      { ...deps, now },
    );
    return { handled: true, intent: null, appointmentId: null };
  }

  const { client, messageId, target, ruleIntent, byRuleOnly, followUp, ownerWroteRecently, ai, ambiguous } = step;

  // Decisão. Fora da transação: o modelo vai para a rede e não deve segurar o banco
  // 1. número sozinho (aviso antigo com menu) ou mudança de ideia depois de confirmar → regra; 2. IA ligada, dentro da janela e dos limites → modelo;
  // 3. IA desligada, falhou, fora do limite ou abaixo de 0,9 → regras de palavras; 4. ninguém entendeu → aviso à dona
  const byRule = (intent: Intent): AiPlan => ({ action: "apply", intent, sendAck: true });
  let plan: AiPlan;
  // O que a IA achou (só para guardar a resposta não entendida; nunca vai para log com o texto)
  const read: { verdict: AiVerdict | null } = { verdict: null };
  // Pediu para remarcar já dizendo o dia: nada para a cliente, a dona é avisada e combina
  let preferenceToOwner = false;
  if (target && followUp)
    // Continuação de um pedido de remarcar: a dona lê e responde (uma vez por pergunta)
    plan = {
      action: "silent",
      guess: null,
      quiet: target.handedOff || ownerWroteRecently || !(msg.media || looksLikeAnswer(msg.text)),
    };
  else if (ruleIntent && byRuleOnly) plan = byRule(ruleIntent);
  else if (ai && target && deps.classify) {
    const classify = deps.classify;
    plan = await planAiReply(
      {
        ...ai,
        media: !!msg.media,
        text: msg.text,
        alreadyHandedOff: target.handedOff,
      },
      async () => (read.verdict = await classify(msg.text, t.aiRules)),
    );
    // Modelo não leu (dona na conversa, teto de leituras), falhou ou não teve certeza para aplicar: valem as regras
    // de hoje (com resposta, como sempre; o teto de 24 h vale só para o que a IA decide). Com certeza ≥ 0,9 o modelo
    // vence a regra
    if (ruleIntent && plan.action !== "apply") plan = byRule(ruleIntent);
    // Remarcar já dizendo o dia (o modelo viu a preferência, mesmo sem certeza para aplicar): sem a pergunta de data
    if (plan.action === "apply" && plan.intent === "reschedule" && read.verdict?.preference) {
      plan = { ...plan, sendAck: false };
      preferenceToOwner = true;
    }
  } else if (ruleIntent) plan = byRule(ruleIntent);
  else if (target && looksLikeAnswer(msg.text))
    // IA desligada (ou sem modelo): parece resposta mas não deu para entender; a dona fica sabendo uma vez
    plan = { action: "silent", guess: null, quiet: target.handedOff };
  else plan = { action: "silent", guess: null, quiet: true };

  // Dia/horário que ela quer para remarcar: na resposta à pergunta de data (continuação) ou já no próprio pedido
  // ("preciso remarcar pra sexta"). Regra primeiro, de graça; se a regra não achou, o modelo lê (IA ligada)
  let pref: DatePref | null = null;
  const asksReschedule = plan.action === "apply" && plan.intent === "reschedule";
  if (target && !msg.media && looksLikeAnswer(msg.text) && !ownerWroteRecently && (followUp || asksReschedule)) {
    const today = todayStr(now);
    pref = parseDatePref(msg.text, today);
    if (!pref && t.aiEnabled && deps.extractDate && (followUp || preferenceToOwner))
      pref = await deps.extractDate(msg.text, today);
    // Já disse o dia junto do pedido: não pergunta a data de novo
    if (pref && asksReschedule && plan.action === "apply") {
      plan = { ...plan, sendAck: false };
      preferenceToOwner = true;
    }
  }

  let intent: Intent | null = null;
  let appointmentId: string | null = null;
  let correction = false;
  let ack: string | null = null;
  let handedOff = false;
  if (target && plan.action === "apply") {
    // Correção que não muda nada (mesma intenção) só fica na conversa
    const changes = !target.correction || currentIntent(target) !== plan.intent;
    if (changes) {
      intent = plan.intent;
      appointmentId = target.id;
      correction = target.correction;
      // Respostas da cliente desligadas em Ajustes > Mensagens: o pedido vale, mas nada é respondido
      if (plan.sendAck && t.replyOn)
        ack = replyText(plan.intent, { startsAt: target.startsAt, client: client.name }, now, {
          name: t.name,
          fullName: t.fullName,
          replies: { confirm: t.replyConfirm, reschedule: t.replyReschedule, cancel: t.replyCancel },
        });
    }
  } else if (target && plan.action === "silent" && !plan.quiet) {
    // Avisa a dona uma vez por pergunta (marca para não repetir o aviso a cada mensagem)
    handedOff = true;
  }

  if (appointmentId && intent) {
    const apptId = appointmentId;
    const applied = intent;
    await withTenant(tenantId, async (tx) => {
      await tx.update(messages).set({ intent: applied, appointmentId: apptId }).where(eq(messages.id, messageId));
      // Só se o agendamento continua como estava quando a mensagem foi lida (a dona pode ter mudado no meio)
      await tx
        .update(appointments)
        .set({
          status: STATUS_FOR[applied],
          replyAt: now,
          cancelAskedAt: applied === "cancel" ? now : null,
          linkRequestAt: null,
          aiRequestAt: null,
          // Já disse o dia que quer: a dona combina (marca o aviso, como na passagem para ela)
          ...(preferenceToOwner
            ? { aiHandoffAt: sql`coalesce(${appointments.aiHandoffAt}, ${now.toISOString()}::timestamptz)` }
            : {}),
        })
        .where(
          and(
            eq(appointments.id, apptId),
            // Agendamento do link ainda sem o ok da dona nunca é confirmado pela cliente
            eq(appointments.awaitingOwner, false),
            isNull(appointments.publicHoldUntil),
            // Comparação em milissegundos (o Date do JS não guarda os microssegundos do Postgres)
            sql`date_trunc('milliseconds', ${appointments.startsAt}) = ${target!.startsAt.toISOString()}::timestamptz`,
            inArray(appointments.status, ["pending_confirmation", "confirmed", "reschedule_requested"]),
          ),
        );
    }, CLIENT_WHATSAPP);
  } else if (target && handedOff) {
    const apptId = target.id;
    await withTenant(tenantId, (tx) =>
      tx
        .update(appointments)
        .set({ aiHandoffAt: now })
        .where(and(eq(appointments.id, apptId), isNull(appointments.aiHandoffAt))),
    );
  }

  // Continuação do pedido de remarcar ("desculpa", "pode ser quinta?"): fica ligada ao horário para a dona ler no card
  if (target && followUp && !intent) {
    const apptId = target.id;
    await withTenant(tenantId, (tx) =>
      tx.update(messages).set({ appointmentId: apptId }).where(eq(messages.id, messageId)),
    );
  }

  // Guarda o pedido de dia/horário (o card "Quer remarcar" mostra e sugere os horários livres perto dele). Na 1ª vez,
  // a cliente fica sabendo que foi anotado; a profissional decide o horário e a cliente recebe o aviso de remarcação
  let prefAck: string | null = null;
  if (target && pref) {
    const apptId = target.id;
    const p = pref;
    const first = await withTenant(tenantId, async (tx) => {
      const [row] = await tx
        .update(appointments)
        .set({
          reschedulePrefDate: p.date,
          reschedulePrefTime: p.time,
          reschedulePrefPeriod: p.period,
          reschedulePrefAt: now,
        })
        .where(and(eq(appointments.id, apptId), eq(appointments.status, "reschedule_requested")))
        .returning({ id: appointments.id });
      return row;
    }).catch((e) => {
      console.error(JSON.stringify({ level: "warn", msg: "reschedule_pref_failed", ...errCode(e) }));
      return undefined;
    });
    if (first && t.replyOn && !isQuietHour(now) && !(await prefAlreadyAcked(tenantId, apptId)))
      prefAck = prefAckText(p);
  }

  // Possível resposta que o sistema não entendeu: guarda para o dono analisar e rotular (/admin/respostas).
  // Só dentro da janela, curta, sem mídia e sem a dona na conversa; nada foi aplicado
  // A continuação de um pedido de remarcar (o dia que ela quer) foi entendida: não é resposta perdida
  if ((target || ambiguous) && !intent && !followUp && !msg.media && looksLikeAnswer(msg.text) && !ownerWroteRecently) {
    const decision = ambiguous
      ? "ambiguous"
      : plan.action === "silent" && plan.guess && plan.guess !== "confirm"
        ? "guess"
        : plan.action === "silent" && !plan.quiet
          ? "alerted"
          : "silent";
    await withTenant(tenantId, (tx) =>
      recordUnclear(tx, {
        tenantId,
        clientId: client.id,
        appointmentId: target?.id ?? null,
        question: ambiguous ? "ambiguous" : "reminder",
        body: msg.text,
        aiIntent: read.verdict?.intent ?? null,
        aiConfidence: read.verdict?.confidence ?? null,
        decision,
      }),
    ).catch(() => {});
  }

  // De 21h às 6h nada automático sai: guarda só o pedido (`@confirm`); o texto é montado na hora de sair (às 6h,
  // "amanhã" já virou "hoje") e só sai se o horário continuar como a cliente deixou (messaging/pending.ts)
  if (ack && target && intent && isQuietHour(now)) {
    const apptId = target.id;
    const body = pendingMarker(intent);
    await withTenant(tenantId, (tx) =>
      tx.update(appointments).set({ pendingReply: body }).where(eq(appointments.id, apptId)),
    ).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "pending_reply_failed", ...errCode(e) })));
    ack = null;
  }

  if (ack) await sendAutoReply(deps, tenantId, client, target?.id ?? null, ack);
  if (prefAck) await sendAutoReply(deps, tenantId, client, target?.id ?? null, prefAck);

  if (deps.push) {
    const push = deps.push;
    const guess = plan.action === "apply" ? null : plan.guess;
    // Com o dia pedido, tocar abre Pendências (o card já sugere os horários); senão, a conversa com a cliente
    const title = pref
      ? `${firstName(client.name)} quer remarcar para ${formatDatePref(pref)}`
      : pushTitle(client.name, intent, guess, correction, handedOff, ambiguous);
    const url = pref ? "/pendencias" : `/agenda?conversa=${client.id}`;
    if (title) {
      // Vai à profissional do atendimento e à dona/admin; sem atendimento (conversa solta), só dona/admin
      // Se a lista de logins falhar, avisa todos os aparelhos (melhor repetido do que perder o aviso)
      const members = await membersOf(tenantId).catch(() => null);
      const only = members?.length ? appointmentRecipients(members, target?.professionalId ?? null) : undefined;
      await withTenant(tenantId, (tx) => sendToAll(tx, push, { title, body: msg.text.slice(0, 140), url }, only),
      ).catch((e) => console.error(JSON.stringify({ level: "warn", msg: "reply_push_failed", ...errCode(e) })));
    }
  }
  return { handled: true, intent, appointmentId };
}

/** Resposta automática à cliente, gravada na conversa. Falha só loga: o que mudou no banco já vale. */
async function sendAutoReply(
  deps: InboundDeps,
  tenantId: string,
  client: { id: string; phone: string },
  appointmentId: string | null,
  body: string,
) {
  try {
    const port = await deps.portFor(tenantId);
    const sent = port ? await port.sendText(client.phone, body) : null;
    if (sent)
      await withTenant(tenantId, (tx) =>
        recordMessage(tx, tenantId, {
          clientId: client.id,
          appointmentId,
          direction: "out",
          kind: "auto_reply",
          body,
          externalId: sent.id,
        }),
      );
  } catch (e) {
    console.error(JSON.stringify({ level: "warn", msg: "auto_reply_failed", ...errCode(e) }));
  }
}

/** "Anotado" à cliente, uma vez por pedido: ela sabe que a profissional vai confirmar o novo horário. */
export const prefAckText = (p: DatePref) =>
  `Anotado: ${formatDatePref(p)}. Vou verificar a agenda e confirmo o novo horário por aqui.`;

/** O "Anotado" já saiu para este horário (a cliente mandou outra data depois)? */
async function prefAlreadyAcked(tenantId: string, appointmentId: string): Promise<boolean> {
  const [row] = await withTenant(tenantId, (tx) =>
    tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(
          eq(messages.appointmentId, appointmentId),
          eq(messages.direction, "out"),
          eq(messages.kind, "auto_reply"),
          sql`${messages.body} like 'Anotado:%'`,
        ),
      )
      .limit(1),
  );
  return !!row;
}
