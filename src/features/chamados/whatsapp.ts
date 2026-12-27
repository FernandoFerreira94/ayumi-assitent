// Chamados pelo WhatsApp: roda no servidor, como dono do banco. Aqui "a pessoa" é o telefone, então toda leitura e
// escrita é presa ao `phone_key`: número de chamado alheio é igual a número que não existe.
//
// Travas, sempre nesta ordem: telefone (advisory) e depois a linha do chamado. O lado do salão trava o salão e
// depois a linha, e o Admin só a linha, então não há ciclo. Dentro de transação use só o `tx`: pedir outra
// conexão pode travar o pool.
import "server-only";
import { sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { phoneKey } from "@/features/suporte-ia/identify";
import { inAppSql, phoneAccess } from "./access";
import { dismissSuggestion } from "./admin-write";
import { IN_CHECK } from "./core";
import {
  askSeenAt,
  canReopen,
  defaultTitle,
  joinTarget,
  NEW_PER_DAY,
  nextStatus,
  REOPEN_DAYS,
  saysItWorked,
  SUMMARY_MAX,
  titleFrom,
  type Ask,
  type TicketEvent,
  type TicketReason,
  type TicketRef,
  type TicketStatus,
} from "./rules";

export type PhoneTicket = TicketRef & { canReopen: boolean; inApp: boolean };
export type OpenInput = {
  phone: string;
  tenantId: string | null;
  reason: TicketReason;
  title: string | null;
  summary: string;
  hinted: number | null;
  text: string;
  externalId: string;
  /** Id com que esta mesma mensagem já foi gravada num chamado: se o assunto entrar nele, não repete. */
  storedAs?: string;
  /** A pessoa tem mais de um salão e não disse de qual é (`tenantId` nulo). */
  severalSalons?: boolean;
};
/** Mensagem do WhatsApp: o texto literal e o id, que impede gravar duas vezes. */
export type Incoming = { text: string; externalId: string };
export type TicketPort = {
  /** Não resolvidos e resolvidos há até 7 dias, no máximo 5, os mais novos primeiro. */
  forPhone(phone: string, now: Date): Promise<PhoneTicket[]>;
  /** Abre um chamado ou entra num que já trata do assunto (`joined`). `joined && inApp`: nada foi gravado. */
  open(input: OpenInput, now: Date): Promise<{ number: number; title: string; joined: boolean; inApp: boolean }>;
  /** `so_no_sistema`: chamado respondido no sistema, nada gravado. */
  update(
    phone: string,
    number: number,
    action: "responder" | "confirmar" | "reabrir",
    m: Incoming,
    now: Date,
  ): Promise<"ok" | "nao_encontrado" | "nao_permitido" | "so_no_sistema">;
  /**
   * Grava no chamado em "Esperando você" perguntado por último ou, sem nenhum, no encerrado por falta de resposta
   * há até 7 dias (reabre); `null` = não há, nada gravado. Com `only`, grava naquele chamado ou em nenhum.
   * `confirmed`: o chamado esperava o "deu certo", a mensagem é um sim, e ele foi encerrado.
   * `inApp`: o chamado é respondido no sistema, nada gravado.
   */
  answerWaiting(
    phone: string,
    m: Incoming,
    now: Date,
    only?: number,
  ): Promise<{ number: number; confirmed: boolean; inApp: boolean } | null>;
  /** O dono respondeu pelo celular: só entra se a pessoa tem um único chamado não resolvido. */
  ownerSpoke(phone: string, m: Incoming, now: Date): Promise<void>;
};

type DbOrTx = Pick<Tx, "execute">;

const LIST_MAX = 5;
/** Janela e quantidade de mensagens da conversa que formam a primeira mensagem do chamado. */
const CONTEXT_MINUTES = 30;
const CONTEXT_MESSAGES = 5;
const BODY_MAX = 2000;
const NO_TEXT = "[mandou uma foto, áudio ou arquivo]";
/** O título de um chamado do app é o texto da pessoa, e o telefone pode ser o da recepção. */
const APP_TICKET_TITLE = "Chamado aberto pelo sistema";

const at = (d: Date) => sql`${d.toISOString()}::timestamptz`;
/** O banco recusa corpo vazio ou longo demais; no corte fica o fim, que é o mais recente. */
const toBody = (text: string) => text.trim().slice(-BODY_MAX).trim() || NO_TEXT;

type Ticket = PhoneTicket & { id: string; tenantId: string | null; confirmed: boolean };
type Row = {
  id: string;
  tenant_id: string | null;
  number: string | number;
  title: string;
  source: "whatsapp" | "app";
  in_app: boolean;
  status: TicketStatus;
  reason: TicketReason | null;
  resolved_at: string | Date | null;
  confirmed_at: string | Date | null;
  created_at: string | Date;
};

const COLUMNS = sql`id, tenant_id, number, title, source, ${inAppSql("support_tickets")} as in_app, status, reason,
  resolved_at, confirmed_at, created_at`;

const shownTitle = (r: Pick<Row, "source" | "title">) => (r.source === "app" ? APP_TICKET_TITLE : r.title);

function toTicket(r: Row, now: Date): Ticket {
  const resolvedAt = r.resolved_at ? new Date(r.resolved_at) : null;
  return {
    id: r.id,
    tenantId: r.tenant_id,
    number: Number(r.number),
    title: shownTitle(r),
    inApp: r.in_app,
    status: r.status,
    reason: r.reason,
    resolvedAt,
    createdAt: new Date(r.created_at),
    confirmed: r.confirmed_at !== null,
    canReopen: canReopen({ status: r.status, resolvedAt }, now),
  };
}

const lockPhone = (tx: DbOrTx, key: string) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`support-phone:${key}`}))`);

function inPhoneLock<T>(phone: string, fn: (tx: Tx, key: string) => Promise<T>): Promise<T> {
  const key = phoneKey(phone);
  // Chave curta juntaria pessoas diferentes
  if (key.length < 10) throw new Error("chamado: telefone inválido");
  return getDb().transaction(async (tx) => {
    await lockPhone(tx, key);
    return fn(tx, key);
  });
}

/** Chamado deste telefone onde a mensagem já foi gravada (webhook repetido). */
async function recorded(tx: DbOrTx, key: string, externalId: string) {
  const [r] = await tx.execute<
    Pick<Row, "number" | "title" | "source" | "in_app"> & { joined: boolean; confirmed: boolean }
  >(sql`
    select t.number, t.title, t.source, ${inAppSql("t")} as in_app, m.created_at > t.created_at as joined,
      t.confirmed_at is not null as confirmed
    from support_ticket_messages m join support_tickets t on t.id = m.ticket_id
    where m.external_id = ${externalId} and t.phone_key = ${key}`);
  return r
    ? { number: Number(r.number), title: shownTitle(r), joined: r.joined, confirmed: r.confirmed, inApp: r.in_app }
    : null;
}

async function recentTickets(db: DbOrTx, key: string, now: Date): Promise<Ticket[]> {
  const since = new Date(now.getTime() - REOPEN_DAYS * 86_400_000);
  const rows = await db.execute<Row>(sql`
    select ${COLUMNS} from support_tickets
    where phone_key = ${key} and (status <> 'resolved' or resolved_at >= ${at(since)})
    order by created_at desc, number desc`);
  return rows.map((r) => toTicket(r, now));
}

async function insertMessage(
  tx: DbOrTx,
  ticket: { id: string; tenantId: string | null },
  author: "customer" | "team",
  body: string,
  externalId: string,
  now: Date,
) {
  await tx.execute(sql`
    insert into support_ticket_messages (ticket_id, tenant_id, author, body, external_id, created_at)
    values (${ticket.id}, ${ticket.tenantId}, ${author}, ${body}, ${externalId}, ${at(now)})`);
}

/** Aplica o evento à situação. A linha precisa estar travada por quem chama. */
async function move(tx: DbOrTx, ticket: Ticket, event: TicketEvent, now: Date) {
  const next = nextStatus(ticket.status, event);
  if (!next) throw new Error(`chamado: ${event} não vale em ${ticket.status}`);
  const waiting = event === "team_reply" ? sql`null` : sql`coalesce(waiting_since, ${at(now)})`;
  await tx.execute(sql`
    update support_tickets set
      status_changed_at = case when status = ${next} then status_changed_at else ${at(now)} end,
      status = ${next},
      waiting_since = ${waiting},
      resolved_at = null,
      confirmed_at = null
    where id = ${ticket.id}`);
}

/** Mensagem da pessoa num chamado: reabre se estava resolvido. */
async function customerWrite(tx: DbOrTx, ticket: Ticket, body: string, externalId: string, now: Date) {
  await insertMessage(tx, ticket, "customer", body, externalId, now);
  await move(tx, ticket, ticket.status === "resolved" ? "reopen" : "customer_message", now);
}

/**
 * O chamado espera o "deu certo" e a pergunta chegou à pessoa: na fila ou sem sair, um "sim" no WhatsApp é sobre
 * outra coisa. A linha precisa estar travada por quem chama: assim a leitura vê a última mensagem da equipe.
 */
async function inCheck(tx: DbOrTx, ticket: Ticket): Promise<boolean> {
  const [check] = await tx.execute<Ask>(sql`
    select m.wa_status, m.wa_claimed_at, m.read_at, m.created_at
    from support_tickets join support_ticket_messages m on m.ticket_id = support_tickets.id and m.wa_kind = 'check'
    where support_tickets.id = ${ticket.id} and ${IN_CHECK}
    order by m.created_at desc, m.id desc limit 1`);
  return !!check && askSeenAt(check) !== null;
}

/** O "sim" ao "Deu certo por aí?": encerra já confirmado. */
async function confirmCheck(tx: DbOrTx, ticket: Ticket, body: string, externalId: string, now: Date) {
  await insertMessage(tx, ticket, "customer", body, externalId, now);
  const next = nextStatus(ticket.status, "customer_confirm");
  if (!next) throw new Error(`chamado: customer_confirm não vale em ${ticket.status}`);
  await tx.execute(sql`
    update support_tickets set status = ${next}, status_changed_at = ${at(now)}, waiting_since = null,
      resolved_at = ${at(now)}, confirmed_at = ${at(now)}
    where id = ${ticket.id}`);
}

/**
 * O que a pessoa escreveu há pouco: o problema costuma vir antes da mensagem que abre o chamado. Começa depois do
 * último chamado dela (não repete o assunto anterior) e sem o código de confirmação do e-mail.
 */
async function recentConversation(tx: DbOrTx, phone: string, key: string, now: Date): Promise<string> {
  const since = new Date(now.getTime() - CONTEXT_MINUTES * 60_000);
  const rows = await tx.execute<{ text: string }>(sql`
    select text from bolha_messages
    where phone = ${phone} and role = 'in' and created_at >= ${at(since)} and created_at <= ${at(now)}
      and created_at > coalesce((select max(created_at) from support_tickets where phone_key = ${key}), '-infinity')
    order by created_at desc, id desc limit ${CONTEXT_MESSAGES}`);
  return rows
    .map((r) => r.text.trim())
    .filter((text) => text && !/^\d{3}\s?\d{3}$/.test(text))
    .reverse()
    .join("\n");
}

async function createTicket(tx: DbOrTx, key: string, input: OpenInput, now: Date) {
  const title = input.title?.trim() ? titleFrom(input.title) : defaultTitle(input.reason);
  const { openedBy, inApp } = input.tenantId
    ? await phoneAccess(tx, input.tenantId, key)
    : { openedBy: null, inApp: false };
  const body = toBody((await recentConversation(tx, input.phone, key, now)) || input.text);
  const [ticket] = await tx.execute<{ id: string; number: string | number }>(sql`
    insert into support_tickets (tenant_id, phone, phone_key, opened_by, source, reason, title, summary,
      status, waiting_since, status_changed_at, created_at, in_app)
    values (${input.tenantId}, ${input.phone}, ${key}, ${openedBy}, 'whatsapp', ${input.reason}, ${title},
      ${input.summary.trim().slice(0, SUMMARY_MAX)}, 'open', ${at(now)}, ${at(now)}, ${at(now)}, ${inApp})
    returning id, number`);
  await insertMessage(tx, { id: ticket!.id, tenantId: input.tenantId }, "customer", body, input.externalId, now);
  return { number: Number(ticket!.number), title, joined: false, inApp };
}

/** Chamado em que o assunto entra em vez de abrir outro; `null` = abrir. */
async function ticketToJoin(tx: DbOrTx, key: string, input: OpenInput, now: Date): Promise<Ticket | null> {
  // Quem atende em dois salões: o assunto de um nunca entra no chamado do outro, que a outra dona vê. Sem salão
  // escolhido, só em chamado sem salão, a não ser que o número tenha sido informado
  const tickets = (await recentTickets(tx, key, now)).filter((t) => {
    if (!t.tenantId || t.tenantId === input.tenantId) return true;
    if (input.tenantId) return false;
    return !input.severalSalons || t.number === input.hinted;
  });
  // `joinTarget` não filtra resolvidos: só recebe os que ainda estão abertos
  const unresolved = tickets.filter((t) => t.status !== "resolved");
  const number = joinTarget(unresolved, input.reason, input.hinted, now);
  if (number !== null) return unresolved.find((t) => t.number === number)!;
  const [day] = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from support_tickets
    where phone_key = ${key} and source = 'whatsapp' and created_at > ${at(new Date(now.getTime() - 86_400_000))}`);
  if ((day?.n ?? 0) < NEW_PER_DAY) return null;
  // Limite do dia: entra no mais recente. Sem nenhum deste salão, abre: perder o pedido seria pior
  // O que ela confirmou que deu certo está encerrado: outro assunto não o reabre
  return unresolved[0] ?? tickets.find((t) => t.canReopen && !t.confirmed) ?? null;
}

export function dbTicketPort(): TicketPort {
  return {
    async forPhone(phone, now) {
      const tickets = await recentTickets(getDb(), phoneKey(phone), now);
      return tickets.slice(0, LIST_MAX).map((t) => ({
        number: t.number,
        title: t.title,
        status: t.status,
        reason: t.reason,
        resolvedAt: t.resolvedAt,
        createdAt: t.createdAt,
        canReopen: t.canReopen,
        inApp: t.inApp,
      }));
    },

    open: (input, now) =>
      inPhoneLock(input.phone, async (tx, key) => {
        const done = await recorded(tx, key, input.externalId);
        if (done) return { number: done.number, title: done.title, joined: done.joined, inApp: done.inApp };
        const target = await ticketToJoin(tx, key, input, now);
        if (!target) return createTicket(tx, key, input, now);
        const joined = { number: target.number, title: target.title, joined: true, inApp: target.inApp };
        if (target.inApp) return joined;
        if (input.storedAs) {
          const [stored] = await tx.execute(
            sql`select 1 from support_ticket_messages where ticket_id = ${target.id} and external_id = ${input.storedAs}`,
          );
          if (stored) return joined;
        }
        // Trava a linha e relê: a equipe pode ter resolvido entre a escolha e agora
        const [row] = await tx.execute<Row>(sql`select ${COLUMNS} from support_tickets where id = ${target.id} for update`);
        await customerWrite(tx, toTicket(row!, now), toBody(input.text), input.externalId, now);
        return joined;
      }),

    update: (phone, number, action, m, now) =>
      inPhoneLock(phone, async (tx, key) => {
        const [row] = await tx.execute<Row>(sql`
          select ${COLUMNS} from support_tickets where number = ${number} and phone_key = ${key} for update`);
        if (!row) return "nao_encontrado";
        if (await recorded(tx, key, m.externalId)) return "ok";
        const ticket = toTicket(row, now);
        if (ticket.inApp) return "so_no_sistema";
        const resolved = ticket.status === "resolved";
        if (action === "confirmar") {
          if (!resolved) {
            // Quem pede é o modelo: encerrar de vez só com um sim inteiro, nunca com "sim, mas…"
            if (!saysItWorked(m.text) || !(await inCheck(tx, ticket))) return "nao_permitido";
            await confirmCheck(tx, ticket, toBody(m.text), m.externalId, now);
            return "ok";
          }
          await insertMessage(tx, ticket, "customer", toBody(m.text), m.externalId, now);
          await tx.execute(sql`update support_tickets set confirmed_at = coalesce(confirmed_at, ${at(now)}) where id = ${ticket.id}`);
          return "ok";
        }
        if (resolved ? !ticket.canReopen : action === "reabrir") return "nao_permitido";
        await customerWrite(tx, ticket, toBody(m.text), m.externalId, now);
        return "ok";
      }),

    answerWaiting: (phone, m, now, only) =>
      inPhoneLock(phone, async (tx, key) => {
        const done = await recorded(tx, key, m.externalId);
        if (done) {
          return { number: done.number, confirmed: !done.inApp && done.confirmed && saysItWorked(m.text), inApp: done.inApp };
        }
        // O aviso do encerramento pede para "só escrever". Ele é gravado com a mesma hora do `resolved_at`,
        // o que separa do resolvido pela equipe
        const since = new Date(now.getTime() - REOPEN_DAYS * 86_400_000);
        const [row] = await tx.execute<Row>(sql`
          select ${COLUMNS} from support_tickets
          where phone_key = ${key} and (status = 'waiting' or (
            status = 'resolved' and confirmed_at is null and resolved_at >= ${at(since)}
            and exists (select 1 from support_ticket_messages c
                        where c.ticket_id = support_tickets.id and c.wa_kind = 'auto_close'
                          and c.created_at = support_tickets.resolved_at)))
            ${only === undefined ? sql`` : sql`and number = ${only}`}
          order by (status = 'waiting') desc,
            (select max(q.created_at) from support_ticket_messages q
             where q.ticket_id = support_tickets.id and q.wa_kind in ('ask', 'check')) desc nulls last,
            status_changed_at desc
          limit 1
          for update`);
        if (!row) return null;
        const ticket = toTicket(row, now);
        if (ticket.inApp) return { number: ticket.number, confirmed: false, inApp: true };
        const confirmed = saysItWorked(m.text) && (await inCheck(tx, ticket));
        if (confirmed) await confirmCheck(tx, ticket, toBody(m.text), m.externalId, now);
        else await customerWrite(tx, ticket, toBody(m.text), m.externalId, now);
        return { number: ticket.number, confirmed, inApp: false };
      }),

    ownerSpoke: (phone, m, now) =>
      inPhoneLock(phone, async (tx, key) => {
        if (await recorded(tx, key, m.externalId)) return;
        const rows = await tx.execute<Row>(sql`
          select ${COLUMNS} from support_tickets where phone_key = ${key} and status <> 'resolved' for update`);
        if (rows.length !== 1) return;
        const ticket = toTicket(rows[0]!, now);
        await insertMessage(tx, ticket, "team", toBody(m.text), m.externalId, now);
        await move(tx, ticket, "team_reply", now);
        await dismissSuggestion(tx, ticket.number, null, now);
      }),
  };
}

/**
 * A pessoa disse de que salão é: os chamados abertos dela sem salão passam para ele, com as mensagens (sem isso o
 * salão não veria o histórico). Chame dentro da transação que grava o vínculo do contato.
 */
export async function linkPhoneTickets(tx: DbOrTx, phone: string, tenantId: string): Promise<void> {
  const key = phoneKey(phone);
  await lockPhone(tx, key);
  const { openedBy, inApp } = await phoneAccess(tx, tenantId, key);
  const linked = await tx.execute<{ id: string }>(sql`
    update support_tickets set tenant_id = ${tenantId}, opened_by = coalesce(opened_by, ${openedBy}), in_app = ${inApp}
    where phone_key = ${key} and tenant_id is null and status <> 'resolved'
    returning id`);
  if (linked.length === 0) return;
  // Comando à parte, depois dos chamados travados: enxerga a mensagem que o Admin acabou de gravar
  await tx.execute(sql`
    update support_ticket_messages set tenant_id = ${tenantId}
    where ticket_id in (${sql.join(linked.map((t) => sql`${t.id}::uuid`), sql`, `)})`);
}
