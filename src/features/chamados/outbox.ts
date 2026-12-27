// Avisos dos chamados pelo WhatsApp e encerramento automático (worker). Roda como dono do banco.
//
// Regra da fila: na dúvida se a mensagem saiu, ela falha e fica visível no Admin, em vez de sair duas vezes.
// Nenhuma transação fica aberta durante o envio. Log: só número do chamado e motivo.
import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { dbBolhaStore } from "@/features/bolha/store";
import { MessagingOfflineError, MessagingRejectedError, sendFailReason, type MessagingPort } from "@/features/messaging/port";
import type { WaState } from "@/features/messaging/evolution-admin";
import { phoneKey } from "@/features/suporte-ia/identify";
import { errCode, log } from "@/lib/log";
import { inAppSql } from "./access";
import { askSeenAt, AUTO_CLOSE_DAYS, type Ask } from "./rules";
import { autoClosedBody, autoClosedText, noticeText, receivedText, teamText } from "./texts";

export type OutboxDeps = {
  state(): Promise<WaState>;
  port: Pick<MessagingPort, "sendText"> | null;
  optedOut(phone: string): Promise<boolean>;
  now(): Date;
  /** Espera entre um envio e outro. */
  pause(): Promise<void>;
};

type WaKind = "received" | "reply" | "ask" | "resolve" | "auto_close" | "check" | "nudge";
export type Claimed = {
  id: string;
  kind: WaKind;
  body: string;
  attempts: number;
  /** Hora do "Enviar de novo" (nulo se nunca houve): é dela que contam as 24 h. */
  retriedAt: Date | null;
  number: number;
  title: string;
  phone: string;
  /** Respondido no sistema: sai só o aviso com o link. */
  inApp: boolean;
  /** O chamado ainda espera a resposta a que esta mensagem se refere (só o lembrete depende disso). */
  waiting: boolean;
};
type Settled = { status: "pending" | "sent" | "failed" | "skipped"; attempts: number; claimedAt: Date | null };

export type OutboxStore = {
  /** Marca como falha o que ficou preso em envio ou velho demais na fila. */
  expire(cutoff: { stuckBefore: Date; oldBefore: Date }): Promise<{ number: number; reason: "stuck" | "expired" }[]>;
  /** Reserva a próxima mensagem; `null` = nada a enviar, ou já há um envio em andamento. */
  claim(now: Date, tried: string[]): Promise<Claimed | null>;
  settle(id: string, result: Settled): Promise<void>;
  /**
   * Põe o envio no histórico da conversa. `answers` é o id do envio do Admin: tira o silêncio para a Bubbly ouvir a
   * resposta, a não ser que o dono tenha escrito pelo celular depois dele.
   */
  record(phone: string, text: string, answers: string | null, now: Date): Promise<void>;
};

const PER_ROUND = 20;
const MAX_ATTEMPTS = 5;
/** O envio desiste em 10 s: preso há mais que isto, o processo caiu no meio. */
const STUCK_MS = 5 * 60_000;
const EXPIRE_MS = 24 * 3_600_000;
const DAY_MS = 86_400_000;

const at = (d: Date) => sql`${d.toISOString()}::timestamptz`;

const textFor = (m: Claimed): string => {
  if (m.kind === "received") return receivedText(m.number);
  // O lembrete só existe para quem responde no sistema
  if (m.inApp || m.kind === "nudge") return noticeText(m.kind, m.number);
  if (m.kind === "auto_close") return autoClosedText(m.number);
  return teamText(m.kind, m.number, m.body);
};

export async function runTicketOutbox(
  deps: OutboxDeps,
  store: OutboxStore = dbOutboxStore(),
): Promise<{ sent: number; failed: number; skipped: number }> {
  const run = { sent: 0, failed: 0, skipped: 0 };
  const { port } = deps;
  // Fora do ar a rodada nem começa: o aviso espera sem gastar tentativa
  if (!port || (await deps.state().catch(() => "close")) !== "open") return run;

  const now = deps.now().getTime();
  const gone = await store.expire({ stuckBefore: new Date(now - STUCK_MS), oldBefore: new Date(now - EXPIRE_MS) });
  for (const g of gone) log("warn", "ticket_outbox_failed", { number: g.number, reason: g.reason });
  run.failed += gone.length;

  // Uma tentativa por mensagem em cada rodada
  const tried: string[] = [];
  while (tried.length < PER_ROUND) {
    const m = await store.claim(deps.now(), tried);
    if (!m) break;
    tried.push(m.id);
    const release = () => store.settle(m.id, { status: "pending", attempts: m.attempts, claimedAt: m.retriedAt });
    const settle = (status: Settled["status"], attempts = m.attempts) =>
      store.settle(m.id, { status, attempts, claimedAt: deps.now() });

    // Lembrete que perdeu o sentido na fila: a pessoa já respondeu, ou o salão encerrou e o link não abre
    if (m.kind === "nudge" && !(m.waiting && m.inApp)) {
      await settle("skipped");
      run.skipped++;
      continue;
    }

    let optedOut: boolean;
    try {
      optedOut = await deps.optedOut(m.phone);
    } catch (e) {
      // Nada saiu ainda: volta para a fila
      await release();
      log("warn", "ticket_outbox_optout_failed", errCode(e));
      break;
    }
    if (optedOut) {
      await settle("skipped");
      run.skipped++;
      continue;
    }

    if (tried.length > 1) await deps.pause();
    const text = textFor(m);
    try {
      await port.sendText(m.phone, text);
    } catch (e) {
      if (e instanceof MessagingOfflineError) {
        await release();
        break;
      }
      const reason = sendFailReason(e);
      const attempts = m.attempts + 1;
      // Tempo esgotado: pode ter saído, então não repete sozinho
      const final = e instanceof MessagingRejectedError || reason === "transient:timeout" || attempts >= MAX_ATTEMPTS;
      if (final) {
        await settle("failed", attempts);
        run.failed++;
        log("warn", "ticket_outbox_failed", { number: m.number, reason });
      } else {
        await store.settle(m.id, { status: "pending", attempts, claimedAt: m.retriedAt });
      }
      continue;
    }

    // Saiu: marca antes de qualquer outra coisa. Se a marcação falhar, a linha fica em `sending` e não é reenviada
    await settle("sent");
    run.sent++;
    const fromAdmin = m.kind !== "received" && m.kind !== "auto_close" && m.kind !== "nudge";
    await store.record(m.phone, text, fromAdmin ? m.id : null, deps.now()).catch((e) => {
      log("warn", "ticket_outbox_record_failed", { number: m.number, ...errCode(e) });
    });
  }
  return run;
}

/** Telefones de contato que são a mesma pessoa (com ou sem o 55 e o nono dígito). */
async function contactsOf(phone: string) {
  const key = phoneKey(phone);
  const rows = await getDb().execute<{ phone: string; opted_out: boolean }>(sql`
    select phone, opted_out_at is not null as opted_out from bolha_contacts where phone like ${`%${key.slice(-8)}`}`);
  return rows.filter((r) => phoneKey(r.phone) === key);
}

export async function isOptedOut(phone: string): Promise<boolean> {
  return (await contactsOf(phone)).some((c) => c.opted_out);
}

export function dbOutboxStore(): OutboxStore {
  return {
    async expire({ stuckBefore, oldBefore }) {
      const fail = async (reason: "stuck" | "expired", where: SQL) => {
        const rows = await getDb().execute<{ number: string | number }>(sql`
          update support_ticket_messages m set wa_status = 'failed'
          from support_tickets t where t.id = m.ticket_id and ${where}
          returning t.number`);
        return rows.map((r) => ({ number: Number(r.number), reason }));
      };
      return [
        ...(await fail("stuck", sql`m.wa_status = 'sending' and m.wa_claimed_at < ${at(stuckBefore)}`)),
        // Numa linha na fila, `wa_claimed_at` só está preenchido depois de um "Enviar de novo"
        ...(await fail("expired", sql`m.wa_status = 'pending' and coalesce(m.wa_claimed_at, m.created_at) < ${at(oldBefore)}`)),
      ];
    },

    claim: (now, tried) =>
      getDb().transaction(async (tx: Tx) => {
        // Um envio por vez no número todo, mesmo com dois workers no ar; a trava solta junto com a transação
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('support-outbox'))`);
        const skip = tried.length
          ? sql`and m.id not in (${sql.join(tried.map((id) => sql`${id}::uuid`), sql`, `)})`
          : sql``;
        const [r] = await tx.execute<{
          id: string;
          kind: WaKind;
          body: string;
          attempts: number;
          retried_at: string | Date | null;
          number: string | number;
          title: string;
          phone: string;
          in_app: boolean;
          waiting: boolean;
        }>(sql`
          with next as (
            select m.id, m.wa_claimed_at as retried_at, t.number, t.title, t.phone, ${inAppSql("t")} as in_app,
              (t.status = 'waiting' and m.created_at >= t.status_changed_at) as waiting
            from support_ticket_messages m join support_tickets t on t.id = m.ticket_id
            where m.wa_status = 'pending' and m.wa_kind is not null and t.phone is not null ${skip}
              and not exists (select 1 from support_ticket_messages busy where busy.wa_status = 'sending')
              and not exists (
                select 1 from support_ticket_messages p
                where p.ticket_id = m.ticket_id and p.wa_status in ('pending', 'sending')
                  and (p.created_at, p.id) < (m.created_at, m.id))
            order by m.created_at, m.id limit 1
            for update of m skip locked
          )
          update support_ticket_messages u set wa_status = 'sending', wa_claimed_at = ${at(now)}
          from next where u.id = next.id
          returning u.id, u.wa_kind as kind, u.body, u.wa_attempts as attempts,
            next.retried_at, next.number, next.title, next.phone, next.in_app, next.waiting`);
        if (!r) return null;
        return {
          id: r.id,
          kind: r.kind,
          body: r.body,
          attempts: r.attempts,
          retriedAt: r.retried_at ? new Date(r.retried_at) : null,
          number: Number(r.number),
          title: r.title,
          phone: r.phone,
          inApp: r.in_app,
          waiting: r.waiting,
        };
      }),

    async settle(id, { status, attempts, claimedAt }) {
      await getDb().execute(sql`
        update support_ticket_messages set wa_status = ${status}, wa_attempts = ${attempts},
          wa_claimed_at = ${claimedAt ? at(claimedAt) : sql`null`}
        where id = ${id}`);
    },

    async record(phone, text, answers, now) {
      const store = dbBolhaStore();
      let contacts = (await contactsOf(phone)).map((c) => c.phone);
      if (!contacts.length) {
        await getDb().execute(sql`
          insert into bolha_contacts (phone, first_seen_at, last_message_at) values (${phone}, ${at(now)}, ${at(now)})
          on conflict (phone) do nothing`);
        contacts = [phone];
      }
      // No contato que a pessoa usa para escrever, para a IA saber do que ela está falando
      await store.saveOutgoing({ phone: contacts.includes(phone) ? phone : contacts[0]!, text, kind: "notice" }, now);
      if (!answers) return;
      const [owner] = await getDb().execute(sql`
        select 1 from bolha_messages b join support_ticket_messages m on m.id = ${answers}
        where b.phone in (${sql.join(contacts.map((c) => sql`${c}`), sql`, `)})
          and b.role = 'out' and b.kind = 'person' and b.created_at > m.created_at
        limit 1`);
      if (!owner) for (const c of contacts) await store.setHumanUntil(c, null);
    },
  };
}

/**
 * "Esperando você" há 7 dias sem resposta: encerra, com aviso. Para quem não responde no sistema, qualquer mensagem
 * dela no WhatsApp (em qualquer assunto) segura o chamado. Os 7 dias contam do que vier por último: o "Pedir informação" ou o "Deu certo por aí?" (`status_changed_at`) ou a chegada dele à
 * pessoa. Devolve quantos encerrou.
 */
export async function autoCloseTickets(now: Date): Promise<number> {
  const before = new Date(now.getTime() - AUTO_CLOSE_DAYS * DAY_MS);
  const stale = await getDb().execute<{ id: string }>(
    sql`select id from support_tickets where status = 'waiting' and status_changed_at < ${at(before)}`,
  );
  let closed = 0;
  for (const { id } of stale) {
    closed += await getDb().transaction(async (tx) => {
      // Relê com a linha travada: a pessoa ou a equipe podem ter mexido agora
      const [t] = await tx.execute<{
        number: string | number;
        tenant_id: string | null;
        phone: string | null;
        status_changed_at: string | Date;
        in_app: boolean;
      }>(sql`
        select number, tenant_id, phone, status_changed_at, ${inAppSql("support_tickets")} as in_app
        from support_tickets
        where id = ${id} and status = 'waiting' and status_changed_at < ${at(before)} for update`);
      if (!t) return 0;
      const [ask] = await tx.execute<Ask>(sql`
        select wa_status, wa_claimed_at, read_at, created_at from support_ticket_messages
        where ticket_id = ${id} and wa_kind in ('ask', 'check') order by created_at desc, id desc limit 1`);
      if (ask) {
        const seen = askSeenAt(ask);
        if (!seen || seen >= before) return 0;
      }
      // No sistema, o que chega pelo WhatsApp não é resposta ao chamado
      if (t.phone && !t.in_app) {
        const key = phoneKey(t.phone);
        const spoke = await tx.execute<{ phone: string }>(sql`
          select distinct phone from bolha_messages
          where role = 'in' and created_at > ${at(new Date(t.status_changed_at))} and phone like ${`%${key.slice(-8)}`}`);
        if (spoke.some((m) => phoneKey(m.phone) === key)) return 0;
      }
      await tx.execute(sql`
        insert into support_ticket_messages (ticket_id, tenant_id, author, body, wa_kind, wa_status, created_at)
        values (${id}, ${t.tenant_id}, 'system', ${(t.in_app ? autoClosedBody : autoClosedText)(Number(t.number))}, 'auto_close',
          ${t.phone ? "pending" : "none"}, ${at(now)})`);
      await tx.execute(sql`
        update support_tickets set status = 'resolved', waiting_since = null, resolved_at = ${at(now)},
          status_changed_at = ${at(now)}, confirmed_at = null
        where id = ${id}`);
      return 1;
    });
  }
  return closed;
}
