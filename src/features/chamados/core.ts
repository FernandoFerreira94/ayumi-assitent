// Lado do salão: roda dentro de withTenant (app_user + RLS). A RLS separa os salões; quem vê o quê dentro do
// salão é o `visibleTo`, que toda leitura e escrita de chamado usa.
import { sql, type SQL } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { phoneKey } from "@/features/suporte-ia/identify";
import { SUPPORT_MAX_PER_HOUR } from "@/features/support/rules";
import type { Role } from "@/features/team/permissions";
import { canReopen, NEW_PER_DAY, nextStatus, titleFrom, type TicketStatus } from "./rules";
import { receivedBody } from "./texts";

export type Viewer = { userId: string; role: Role };
export type TicketRow = {
  number: number;
  title: string;
  status: TicketStatus;
  unread: number;
  createdAt: Date;
  resolvedAt: Date | null;
  confirmedAt: Date | null;
  /** A equipe perguntou se deu certo e o "sim" encerra. */
  checking: boolean;
};
export type TicketMessage = { id: string; author: "customer" | "team" | "system"; body: string; createdAt: Date };
/** `note`: o que a equipe escreveu ao concluir; sai da conversa para aparecer em destaque. */
export type TicketDetail = TicketRow & { messages: TicketMessage[]; note: string | null };
export type WriteResult = "sent" | "reopened" | "not_found" | "closed" | "rate_limited";

/** ÚNICO ponto do recorte por papel: a dona vê todos; os outros, só os que abriram (chamado pode falar de dinheiro). */
export function visibleTo(v: Viewer): SQL {
  return v.role === "owner" ? sql`true` : sql`support_tickets.opened_by = ${v.userId}`;
}

/** Novidade para o cliente. O "recebemos o chamado" fica de fora: é a confirmação do que a própria pessoa fez. */
const NEWS = sql`m.author <> 'customer' and m.read_at is null and m.wa_kind is distinct from 'received'`;

/** Chamado esperando a pessoa cuja última mensagem da equipe pergunta se deu certo. Usa `support_tickets`. */
export const IN_CHECK = sql`coalesce(support_tickets.status = 'waiting' and (
  select k.wa_kind from support_ticket_messages k
  where k.ticket_id = support_tickets.id and k.wa_kind in ('ask', 'check', 'reply')
  order by k.created_at desc, k.id desc limit 1) = 'check', false)`;

type Row = {
  number: string | number;
  title: string;
  status: TicketStatus;
  unread: number;
  created_at: string | Date;
  resolved_at: string | Date | null;
  confirmed_at: string | Date | null;
  checking: boolean;
};
const toDate = (v: string | Date | null) => (v ? new Date(v) : null);
const toRow = (r: Row): TicketRow => ({
  number: Number(r.number),
  title: r.title,
  status: r.status,
  unread: r.unread,
  createdAt: new Date(r.created_at),
  resolvedAt: toDate(r.resolved_at),
  confirmedAt: toDate(r.confirmed_at),
  checking: r.checking,
});

const ROW = sql`support_tickets.number, support_tickets.title, support_tickets.status, support_tickets.created_at,
  support_tickets.resolved_at, support_tickets.confirmed_at, ${IN_CHECK} as checking,
  (select count(*)::int from support_ticket_messages m where m.ticket_id = support_tickets.id and ${NEWS}) as unread`;

/** Não resolvidos primeiro, do mais novo para o mais antigo. */
export async function listTickets(tx: Tx, v: Viewer): Promise<TicketRow[]> {
  const rows = await tx.execute<Row>(sql`
    select ${ROW} from support_tickets where ${visibleTo(v)}
    order by (support_tickets.status = 'resolved'), support_tickets.created_at desc limit 100`);
  return rows.map(toRow);
}

/** Perguntas e encerramentos da equipe ou do sistema (`wa_kind`), para achar a nota que ainda vale. */
const CYCLE: ReadonlySet<string> = new Set(["ask", "check", "resolve", "auto_close"]);

export async function getTicket(tx: Tx, v: Viewer, number: number): Promise<TicketDetail | null> {
  const [t] = await tx.execute<Row & { id: string }>(sql`
    select support_tickets.id, ${ROW} from support_tickets
    where support_tickets.number = ${number} and ${visibleTo(v)}`);
  if (!t) return null;
  // Abrir grava a mensagem e o "recebemos" na mesma transação (mesmo horário): a da pessoa vem antes
  const messages = await tx.execute<{
    id: string;
    author: TicketMessage["author"];
    body: string;
    created_at: string | Date;
    wa_kind: string | null;
  }>(sql`
    select * from (
      select id, author, body, created_at, wa_kind from support_ticket_messages
      where ticket_id = ${t.id} order by created_at desc limit 200
    ) m order by created_at, (author <> 'customer'), id`);
  // Encerrar de novo sempre passa por uma destas: se a última não é "concluir", a nota antiga não vale mais
  const last = messages.findLast((m) => CYCLE.has(m.wa_kind ?? ""));
  const closing = t.status === "resolved" && last?.wa_kind === "resolve" ? last : null;
  return {
    ...toRow(t),
    note: closing?.body ?? null,
    messages: messages
      .filter((m) => m !== closing)
      .map((m) => ({ id: m.id, author: m.author, body: m.body, createdAt: new Date(m.created_at) })),
  };
}

/**
 * Quantos chamados têm novidade e qual foi o último (selo do menu e cartão do Painel). `except`: chamado que a tela
 * já mostra de outro jeito e não entra na conta.
 */
export async function unreadTickets(tx: Tx, v: Viewer, except?: number): Promise<{ count: number; latest: number | null }> {
  const [r] = await tx.execute<{ count: number; latest: string | number | null }>(sql`
    select count(distinct support_tickets.id)::int as count,
           (array_agg(support_tickets.number order by m.created_at desc))[1] as latest
    from support_tickets join support_ticket_messages m on m.ticket_id = support_tickets.id
    where ${visibleTo(v)} and ${NEWS} ${except === undefined ? sql`` : sql`and support_tickets.number <> ${except}`}`);
  return { count: r?.count ?? 0, latest: r?.latest == null ? null : Number(r.latest) };
}

/**
 * Chamado em que a equipe espera esta pessoa (alerta do Painel: ler não tira). Só de quem abriu; sem autor
 * conhecido, da dona.
 */
export async function waitingTicket(tx: Tx, v: Viewer): Promise<{ number: number; title: string } | null> {
  const orphan = v.role === "owner" ? sql`or opened_by is null` : sql``;
  const [t] = await tx.execute<{ number: string | number; title: string }>(sql`
    select number, title from support_tickets
    where status = 'waiting' and (opened_by = ${v.userId} ${orphan})
    order by status_changed_at desc limit 1`);
  return t ? { number: Number(t.number), title: t.title } : null;
}

/** Serializa as escritas do salão: os limites não estouram com toques em paralelo. */
const lockSalon = (tx: Tx) =>
  tx.execute(sql`select pg_advisory_xact_lock(hashtext('support:' || current_setting('app.tenant_id')))`);

/**
 * Telefone do login: o do vínculo, senão o do cadastro de profissional. Só a dona cai no comercial (nos outros
 * pode ser o da recepção). `memberships` só o dono do banco lê, então chame ANTES do `withTenant`: pedir outra
 * conexão com a transação do salão aberta pode travar o pool.
 */
export async function loginPhone(userId: string, tenantId: string): Promise<string | null> {
  const [member] = await getDb().execute<{ phone: string | null }>(sql`
    select coalesce(nullif(m.phone_e164, ''), nullif(p.phone_e164, ''),
                    case when m.role = 'owner' then nullif(t.business_phone, '') end) as phone
    from memberships m
    join tenants t on t.id = m.tenant_id
    left join professionals p on p.id = m.professional_id and p.tenant_id = m.tenant_id
    where m.user_id = ${userId} and m.tenant_id = ${tenantId}`);
  return member?.phone || null;
}

export async function openTicket(
  tx: Tx,
  v: Viewer,
  { tenantId, phone }: { tenantId: string; phone: string | null },
  body: string,
): Promise<{ status: "opened"; number: number } | { status: "limit" }> {
  await lockSalon(tx);
  // O limite diário é do salão, não da pessoa: conta sem o recorte e não devolve nada de chamado alheio
  const [day] = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from support_tickets where source = 'app' and created_at > now() - interval '1 day'`);
  if ((day?.n ?? 0) >= NEW_PER_DAY) return { status: "limit" };

  const title = titleFrom(body);
  const [ticket] = await tx.execute<{ id: string; number: string | number }>(sql`
    insert into support_tickets (tenant_id, phone, phone_key, opened_by, source, title, status, waiting_since, in_app)
    values (${tenantId}, ${phone}, ${phone ? phoneKey(phone) : null}, ${v.userId}, 'app', ${title}, 'open', now(), true)
    returning id, number`);
  const number = Number(ticket!.number);
  await tx.execute(sql`
    insert into support_ticket_messages (ticket_id, tenant_id, author, user_id, body)
    values (${ticket!.id}, ${tenantId}, 'customer', ${v.userId}, ${body})`);
  await tx.execute(sql`
    insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind, wa_status)
    values (${ticket!.id}, ${tenantId}, 'system', ${receivedBody(number)}, 'received',
      ${phone ? "pending" : "none"})`);
  return { status: "opened", number };
}

/**
 * Mensagem do cliente num chamado; num resolvido há até 7 dias, reabre. `notifyOwner` é falso quando ele já
 * esperava a equipe: mensagens seguidas geram um aviso só.
 */
export async function replyToTicket(
  tx: Tx,
  v: Viewer,
  number: number,
  body: string,
  now: Date,
): Promise<{ result: WriteResult; notifyOwner: boolean }> {
  const refused = (result: WriteResult) => ({ result, notifyOwner: false });
  await lockSalon(tx);
  // Linha travada: se a equipe resolver ao mesmo tempo, a situação lida aqui é a final
  const [t] = await tx.execute<{
    id: string;
    tenant_id: string;
    status: TicketStatus;
    resolved_at: string | Date | null;
    waiting_since: string | Date | null;
  }>(sql`
    select id, tenant_id, status, resolved_at, waiting_since from support_tickets
    where support_tickets.number = ${number} and ${visibleTo(v)} for update`);
  if (!t) return refused("not_found");
  const reopening = t.status === "resolved";
  if (reopening && !canReopen({ status: t.status, resolvedAt: toDate(t.resolved_at) }, now)) return refused("closed");
  const next = nextStatus(t.status, reopening ? "reopen" : "customer_message");
  if (!next) return refused("closed");
  // O limite por hora é do salão; mensagem com `external_id` é do WhatsApp, que tem o próprio limite por telefone
  const [hour] = await tx.execute<{ n: number }>(sql`
    select count(*)::int as n from support_ticket_messages
    where author = 'customer' and external_id is null and created_at > now() - interval '1 hour'`);
  if ((hour?.n ?? 0) >= SUPPORT_MAX_PER_HOUR) return refused("rate_limited");

  const at = sql`${now.toISOString()}::timestamptz`;
  await tx.execute(sql`
    insert into support_ticket_messages (ticket_id, tenant_id, author, user_id, body)
    values (${t.id}, ${t.tenant_id}, 'customer', ${v.userId}, ${body})`);
  await tx.execute(sql`
    update support_tickets set
      status_changed_at = case when status = ${next} then status_changed_at else ${at} end,
      status = ${next},
      waiting_since = coalesce(waiting_since, ${at}),
      resolved_at = null,
      confirmed_at = null
    where id = ${t.id}`);
  return { result: reopening ? "reopened" : "sent", notifyOwner: reopening || !t.waiting_since };
}

export async function writeToTicket(tx: Tx, v: Viewer, number: number, body: string, now: Date): Promise<WriteResult> {
  return (await replyToTicket(tx, v, number, body, now)).result;
}

/**
 * "Deu certo": encerra o assunto. Falso se esta pessoa não vê um resolvido sem confirmação nem um chamado que
 * espera o "deu certo".
 */
export async function confirmTicket(tx: Tx, v: Viewer, number: number): Promise<boolean> {
  const [t] = await tx.execute<{ id: string }>(sql`
    select id from support_tickets where support_tickets.number = ${number} and ${visibleTo(v)} for update`);
  if (!t) return false;
  // Comando à parte, com a linha já travada: enxerga a pergunta que a equipe tenha acabado de mandar
  const rows = await tx.execute(sql`
    update support_tickets set
      status_changed_at = case when status = 'resolved' then status_changed_at else now() end,
      status = 'resolved',
      waiting_since = null,
      resolved_at = coalesce(resolved_at, now()),
      confirmed_at = now()
    where id = ${t.id} and confirmed_at is null and (status = 'resolved' or ${IN_CHECK})
    returning id`);
  return rows.length > 0;
}

export async function markTicketRead(tx: Tx, v: Viewer, number: number): Promise<void> {
  await tx.execute(sql`
    update support_ticket_messages set read_at = now()
    where author <> 'customer' and read_at is null
      and ticket_id in (select id from support_tickets where support_tickets.number = ${number} and ${visibleTo(v)})`);
}
