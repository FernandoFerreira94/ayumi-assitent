// Fila das investigações (worker) e a leitura da sugestão (Admin). Roda como dono do banco. O modelo nunca é chamado
// com transação aberta: a reserva grava `running`, e o resultado só entra se a linha ainda for desta tentativa.
// Log: só número do chamado, resultado, custo e `errCode`.
import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { getDb } from "@/db/client";
import { errCode, log } from "@/lib/log";
import { customerWroteAfter } from "../admin-write";
import { DiagnoseError, TICKET_PROMPT_VERSION, type DiagnoseUsage, type TicketMessageIn } from "./diagnose";
import { findingLines, type Findings } from "./findings";
import type { Diagnosis, Fix, RunResult, TicketFacts } from "./rules";

export type RunOutput = { diagnosis: Diagnosis; findings: Findings | null; usage: DiagnoseUsage };
export type RunDeps = {
  /** `null` = agente desligado. */
  since(): Promise<Date | null>;
  investigate(t: TicketFacts, m: TicketMessageIn[]): Promise<RunOutput>;
  notify(n: number, result: RunResult): Promise<void>;
  now(): Date;
};

export type Job = { runId: string; attempt: number; ticket: TicketFacts; messages: TicketMessageIn[] };
export type RunStore = {
  /** Encerra como falha as investigações que não vão mais rodar; devolve quantas. */
  sweep(since: Date, now: Date): Promise<number>;
  /** Chamados com trabalho, no máximo os de uma rodada. */
  candidates(since: Date, now: Date): Promise<string[]>;
  /** `null` = outro worker pegou, deixou de valer ou o limite do dia acabou. */
  reserve(ticketId: string, since: Date, now: Date): Promise<Job | null>;
  /** `waiting` = sugestão esperando aprovação; `discarded` = chamado saiu de aberto; `lost` = a linha já é de outra. */
  finish(job: Job, out: RunOutput, now: Date): Promise<"waiting" | "discarded" | "lost">;
  fail(job: Job, usage: DiagnoseUsage | null, now: Date): Promise<void>;
};

const PER_ROUND = 5;
const PER_DAY = 100;
const PER_TICKET = 3;
const MAX_ATTEMPTS = 2;
/** Espera o cliente parar de escrever. */
const QUIET_MS = 45_000;
/** Rodando há mais que isto, o processo caiu no meio. */
const STUCK_MS = 5 * 60_000;
const DAY_MS = 86_400_000;
/** Na tela, "investigando" há mais que isto é falha: com o agente desligado ninguém encerra a linha. */
const SHOW_RUNNING_MS = 10 * 60_000;

export async function runTicketAgent(deps: RunDeps, store: RunStore = dbRunStore()): Promise<{ done: number; failed: number }> {
  const run = { done: 0, failed: 0 };
  const since = await deps.since();
  if (!since) return run;
  run.failed = await store.sweep(since, deps.now());

  for (const id of await store.candidates(since, deps.now())) {
    // Um chamado com problema não para os outros
    let number: number | undefined;
    try {
      const job = await store.reserve(id, since, deps.now());
      if (!job) continue;
      number = job.ticket.number;

      let out: RunOutput;
      try {
        out = await deps.investigate(job.ticket, job.messages);
      } catch (e) {
        const spent = e instanceof DiagnoseError ? e : null;
        log("warn", "ticket_agent_failed", { number, costMicros: spent?.usage.costMicros ?? 0, ...errCode(spent?.cause ?? e) });
        await store.fail(job, spent?.usage ?? null, deps.now());
        run.failed++;
        continue;
      }

      const saved = await store.finish(job, out, deps.now());
      if (saved === "lost") continue;
      run.done++;
      const { result } = out.diagnosis;
      log("info", "ticket_agent_done", { number, result, costMicros: out.usage.costMicros });
      if (saved === "waiting")
        await deps.notify(number, result).catch((e) => log("warn", "ticket_agent_notify_failed", { number, ...errCode(e) }));
    } catch (e) {
      log("warn", "ticket_agent_error", { number, ...errCode(e) });
      run.failed++;
    }
  }
  return run;
}

const at = (d: Date) => sql`${d.toISOString()}::timestamptz`;
const ago = (now: Date, ms: number) => at(new Date(now.getTime() - ms));

/** Soma ao que a linha já gastou: a segunda tentativa não apaga o custo da primeira. */
function spend(u: DiagnoseUsage | null): SQL {
  return sql`input_tokens = input_tokens + ${u?.inputTokens ?? 0}, output_tokens = output_tokens + ${u?.outputTokens ?? 0},
    cache_read_tokens = cache_read_tokens + ${u?.cacheReadTokens ?? 0}, cost_micros = cost_micros + ${u?.costMicros ?? 0},
    latency_ms = latency_ms + ${u?.latencyMs ?? 0}, prompt_version = ${TICKET_PROMPT_VERSION}`;
}

/**
 * ÚNICA regra de quem tem investigação para rodar, usada para listar e para reservar (já com o chamado travado).
 * `r` é a última investigação: rodando, só volta para a segunda tentativa (falhou ou travou).
 */
function due(since: Date, now: Date, only: SQL = sql``): SQL {
  return sql`
    select t.id, r.id as run_id, r.status as run_status
    from support_tickets t
    cross join lateral (
      select max(m.created_at) as sent from support_ticket_messages m where m.ticket_id = t.id and m.author = 'customer') c
    left join lateral (
      select x.id, x.status, x.attempts, x.started_at, x.finished_at, x.seen_until
      from support_ticket_runs x where x.ticket_id = t.id order by x.started_at desc, x.id desc limit 1) r on true
    where t.status = 'open' and t.created_at > ${at(since)} and c.sent < ${ago(now, QUIET_MS)}
      and case when r.status = 'running'
        then r.attempts < ${MAX_ATTEMPTS} and (r.finished_at is not null or r.started_at < ${ago(now, STUCK_MS)})
        else (r.seen_until is null or c.sent > r.seen_until)
          and (select count(*) from support_ticket_runs x where x.ticket_id = t.id) < ${PER_TICKET}
      end ${only}
    -- A segunda tentativa vem antes: ela não conta no limite do dia
    order by (r.status = 'running') desc nulls last, c.sent
    limit ${PER_ROUND}`;
}

export function dbRunStore(): RunStore {
  return {
    async sweep(since, now) {
      const rows = await getDb().execute<{ number: string | number }>(sql`
        update support_ticket_runs r set status = 'failed', finished_at = ${at(now)}
        from support_tickets t
        where t.id = r.ticket_id and r.status = 'running'
          and (r.finished_at is not null or r.started_at < ${ago(now, STUCK_MS)})
          and (r.attempts >= ${MAX_ATTEMPTS} or t.status <> 'open' or t.created_at <= ${at(since)})
        returning t.number`);
      for (const r of rows) log("warn", "ticket_agent_abandoned", { number: Number(r.number) });
      return rows.length;
    },

    async candidates(since, now) {
      const rows = await getDb().execute<{ id: string }>(due(since, now));
      return rows.map((r) => r.id);
    },

    reserve: (ticketId, since, now) =>
      getDb().transaction(async (tx): Promise<Job | null> => {
        // Uma reserva por vez: o limite do dia vale mesmo com dois workers
        await tx.execute(sql`select pg_advisory_xact_lock(hashtext('support-ticket-agent'))`);
        const [t] = await tx.execute<{
          number: string | number;
          tenant_id: string | null;
          phone: string | null;
          opened_by: string | null;
          source: TicketFacts["source"];
          reason: TicketFacts["reason"];
          title: string;
        }>(sql`
          select number, tenant_id, phone, opened_by, source, reason, title from support_tickets
          where id = ${ticketId} for update skip locked`);
        if (!t) return null;
        // Com a linha travada, a condição é relida
        const [d] = await tx.execute<{ run_id: string | null; run_status: string | null }>(
          due(since, now, sql`and t.id = ${ticketId}`),
        );
        if (!d) return null;

        const seenUntil = sql`(select max(created_at) from support_ticket_messages
          where ticket_id = ${ticketId} and author = 'customer')`;
        let run: { id: string; attempts: number } | undefined;
        if (d.run_status === "running") {
          [run] = await tx.execute<{ id: string; attempts: number }>(sql`
            update support_ticket_runs set attempts = attempts + 1, started_at = ${at(now)}, finished_at = null,
              seen_until = ${seenUntil}
            where id = ${d.run_id} and status = 'running'
            returning id, attempts`);
        } else {
          const [day] = await tx.execute<{ n: number }>(sql`
            select count(*)::int as n from support_ticket_runs where started_at > ${ago(now, DAY_MS)}`);
          if (day!.n >= PER_DAY) return null;
          await tx.execute(sql`
            update support_ticket_runs set decision = 'superseded', decided_at = ${at(now)}
            where ticket_id = ${ticketId} and decision = 'waiting'`);
          // Reaberto = foi encerrado (pela equipe ou por falta de resposta) depois da última investigação
          [run] = await tx.execute<{ id: string; attempts: number }>(sql`
            insert into support_ticket_runs (ticket_id, trigger, status, seen_until, started_at)
            select ${ticketId}::uuid,
              case
                when prev.started is null then 'opened'
                when exists (select 1 from support_ticket_messages m where m.ticket_id = ${ticketId}
                  and m.wa_kind in ('resolve', 'auto_close') and m.created_at > prev.started) then 'reopened'
                else 'reply'
              end,
              'running', ${seenUntil}, ${at(now)}
            from (select max(started_at) as started from support_ticket_runs where ticket_id = ${ticketId}) prev
            returning id, attempts`);
        }
        if (!run) return null;

        // Do cliente, só o que `seen_until` cobre: o que chegar depois vence a sugestão
        const messages = await tx.execute<TicketMessageIn>(sql`
          select author, body from support_ticket_messages
          where ticket_id = ${ticketId}
            and (author <> 'customer' or created_at <= (select seen_until from support_ticket_runs where id = ${run.id}))
          order by created_at, (author <> 'customer'), id`);
        return {
          runId: run.id,
          attempt: run.attempts,
          ticket: {
            id: ticketId,
            number: Number(t.number),
            tenantId: t.tenant_id,
            phone: t.phone,
            openedBy: t.opened_by,
            source: t.source,
            reason: t.reason,
            title: t.title,
          },
          messages: messages.map((m) => ({ author: m.author, body: m.body })),
        };
      }),

    finish: (job, { diagnosis, findings, usage }, now) =>
      getDb().transaction(async (tx) => {
        // Mesma ordem de quem responde pelo Admin: o chamado e depois a investigação
        const [t] = await tx.execute<{ status: string }>(
          sql`select status from support_tickets where id = ${job.ticket.id} for update`,
        );
        // Alguém da equipe respondeu ou encerrou no meio: a sugestão nunca chegou à tela
        const open = t?.status === "open";
        const saved = await tx.execute(sql`
          update support_ticket_runs set status = 'done', result = ${diagnosis.result}, cause = ${diagnosis.cause},
            findings = ${findings ? JSON.stringify(findings) : null}::jsonb, fix = ${diagnosis.fix},
            draft = ${diagnosis.draft}, decision = ${open ? "waiting" : "superseded"},
            decided_at = ${open ? sql`null` : at(now)}, finished_at = ${at(now)}, ${spend(usage)}
          where id = ${job.runId} and status = 'running' and attempts = ${job.attempt}
          returning id`);
        if (saved.length) return open ? "waiting" : "discarded";
        // Perdeu a vez: só o gasto é guardado
        await tx.execute(sql`update support_ticket_runs set ${spend(usage)} where id = ${job.runId}`);
        return "lost";
      }),

    async fail(job, usage, now) {
      // Na primeira falha a linha segue `running`, e `finished_at` preenchido a devolve para a próxima rodada
      const saved = await getDb().execute(sql`
        update support_ticket_runs set
          status = case when attempts >= ${MAX_ATTEMPTS} then 'failed' else 'running' end,
          finished_at = ${at(now)}, ${spend(usage)}
        where id = ${job.runId} and status = 'running' and attempts = ${job.attempt}
        returning id`);
      if (!saved.length) await getDb().execute(sql`update support_ticket_runs set ${spend(usage)} where id = ${job.runId}`);
    },
  };
}

export type Suggestion = {
  id: string;
  status: "running" | "done" | "failed";
  /** O cliente escreveu depois do que foi lido: não pode ser aprovada. */
  stale: boolean;
  runs: number;
  result: RunResult | null;
  cause: string;
  lines: string[];
  failingSalons: number;
  fix: Fix | null;
  draft: string | null;
  decision: string | null;
};

export async function latestSuggestion(ticketId: string, now = new Date()): Promise<Suggestion | null> {
  const [r] = await getDb().execute<
    Omit<Suggestion, "cause" | "lines" | "failingSalons"> & { cause: string | null; findings: Findings | null }
  >(sql`
    select r.id,
      case when r.status = 'running' and r.started_at <= ${ago(now, SHOW_RUNNING_MS)} then 'failed' else r.status end as status,
      r.result, r.cause, r.findings, r.fix, r.draft, r.decision,
      ${customerWroteAfter} as stale,
      (select count(*)::int from support_ticket_runs x where x.ticket_id = r.ticket_id) as runs
    from support_ticket_runs r where r.ticket_id = ${ticketId}
    order by r.started_at desc, r.id desc limit 1`);
  if (!r) return null;
  const { findings, cause, ...rest } = r;
  return {
    ...rest,
    cause: cause ?? "",
    lines: findings ? findingLines(findings) : [],
    failingSalons: findings?.otherSalons.ok ? findings.otherSalons.failing24h : 0,
  };
}
