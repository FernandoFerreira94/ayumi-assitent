// Aprovar, editar ou descartar a sugestão do agente: o único caminho dela até o cliente, e só pelo toque de um admin.
// Roda como dono do banco, sem checagem de admin aqui: quem chama (admin-actions.ts) já passou pelo requireAdmin.
import "server-only";
import { sql } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import type { WaState } from "@/features/messaging/evolution-admin";
import { nextSendable } from "@/features/reminders/quiet";
import { supportBody } from "@/features/support/rules";
import { errCode, log } from "@/lib/log";
import { customerWroteAfter, teamWriteTx, type TeamKind } from "../admin-write";
import type { TicketStatus } from "../rules";
import { isProvenOwner, resendableBookings } from "./findings";
import type { Fix, RunResult } from "./rules";

export type DecideError = "gone" | "stale" | "closed" | "fix_unavailable";
export type DecideDeps = {
  waState(tenantId: string): Promise<WaState>;
  sendPasswordReset(tenantId: string): Promise<boolean>;
};
type Approved = {
  ok: true;
  tenantId: string | null;
  openedBy: string | null;
  number: number;
  edited: boolean;
  kind: TeamKind;
};

/** `so_equipe` não tem tipo: não se aprova. */
const KIND: Record<Exclude<RunResult, "so_equipe">, TeamKind> = {
  falta_dado: "ask",
  defeito: "reply",
  resolvido: "check",
  nada_errado: "check",
};

type Pending = {
  status: string;
  decision: string | null;
  result: RunResult | null;
  fix: Fix | null;
  draft: string | null;
  stale: boolean;
  /** Há uma investigação mais nova neste chamado. */
  replaced: boolean;
  number: string | number;
  ticket_status: TicketStatus;
  tenant_id: string | null;
  phone: string | null;
  opened_by: string | null;
};

async function readRun(db: Pick<Tx, "execute">, runId: string, lock = false): Promise<Pending | undefined> {
  const [r] = await db.execute<Pending>(sql`
    select r.status, r.decision, r.result, r.fix, r.draft, ${customerWroteAfter} as stale,
      exists (select 1 from support_ticket_runs n
        where n.ticket_id = r.ticket_id and (n.started_at, n.id) > (r.started_at, r.id)) as replaced,
      t.number, t.status as ticket_status, t.tenant_id, t.phone, t.opened_by
    from support_ticket_runs r join support_tickets t on t.id = r.ticket_id
    where r.id = ${runId} ${lock ? sql`for update of r` : sql``}`);
  return r;
}

/** O que impede aprovar; `null` = a sugestão ainda vale. */
function refusal(r: Pending | undefined): DecideError | null {
  // Trocada por uma mais nova: para quem está com a antiga na tela, ela venceu
  if (r?.decision === "superseded" && r.replaced) return "stale";
  if (!r || r.status !== "done" || r.decision !== "waiting" || r.result === null || r.result === "so_equipe") {
    return "gone";
  }
  if (r.ticket_status === "resolved") return "closed";
  return r.stale ? "stale" : null;
}

/** O que só dá para conferir ou fazer fora da transação. `false` = o conserto não dá mais para fazer. */
async function fixOutside(r: Pending, deps: DecideDeps, now: Date): Promise<boolean> {
  if (!r.fix) return true;
  const tenantId = r.tenant_id;
  if (!tenantId) return false;
  if (r.fix === "link_senha") {
    // O destino é resolvido pelo servidor, a partir do salão do chamado
    const owner = await isProvenOwner(tenantId, { openedBy: r.opened_by, phone: r.phone });
    return owner && (await deps.sendPasswordReset(tenantId));
  }
  const state = await deps.waState(tenantId).catch((e) => {
    log("warn", "ticket_decide_wa_failed", { number: Number(r.number), ...errCode(e) });
    return null;
  });
  return state === "open" && (await resendableBookings(getDb(), tenantId, now)).length > 0;
}

/**
 * Marca para o worker as confirmações que o reenvio aceita: na próxima rodada ou, no silêncio da noite, às 6h (e aí
 * só as de horários depois disso). Uma nova tentativa que já estava marcada só muda de hora, e a que saiu nesse
 * meio-tempo (`booking_sent_at`) não é marcada de novo.
 */
async function markResend(tx: Tx, tenantId: string, now: Date): Promise<boolean> {
  const sendAt = nextSendable(now);
  const ids = await resendableBookings(tx, tenantId, sendAt);
  if (!ids.length) return false;
  // Janela estreita aceita: com dois workers no ar (deploy), uma tentativa que já está em envio pode sair duas vezes
  const marked = await tx.execute(sql`
    update appointments set booking_retry_at = ${sendAt.toISOString()}::timestamptz
    where tenant_id = ${tenantId} and booking_sent_at is null
      and id in (${sql.join(ids.map((id) => sql`${id}::uuid`), sql`, `)})
    returning id`);
  return marked.length > 0;
}

/** Desfaz a transação inteira. */
class Refused extends Error {
  constructor(readonly reason: DecideError) {
    super(reason);
  }
}

export async function approveSuggestion(
  input: { runId: string; body: string; userId: string; now: Date },
  deps: DecideDeps,
): Promise<Approved | { ok: false; error: DecideError }> {
  const { runId, body, userId, now } = input;
  const before = await readRun(getDb(), runId);
  const early = refusal(before);
  if (early) return { ok: false, error: early };
  if (!(await fixOutside(before!, deps, now))) return { ok: false, error: "fix_unavailable" };

  try {
    return await getDb().transaction(async (tx): Promise<Approved> => {
      // Mesma ordem do worker e do envio manual: o chamado e depois a investigação
      await tx.execute(sql`
        select t.id from support_tickets t join support_ticket_runs r on r.ticket_id = t.id
        where r.id = ${runId} for update of t`);
      const r = await readRun(tx, runId, true);
      const reason = refusal(r);
      if (reason) throw new Refused(reason);
      const { result, fix, draft, tenant_id: tenantId } = r!;
      if (fix === "reenviar_confirmacoes" && !(tenantId && (await markResend(tx, tenantId, now)))) {
        throw new Refused("fix_unavailable");
      }

      const number = Number(r!.number);
      const kind = KIND[result as keyof typeof KIND];
      const done = await teamWriteTx(tx, number, kind, userId, body, now);
      if (!done) throw new Refused("closed");
      // Mesma limpeza do corpo: quebra de linha diferente não conta como edição
      const edited = supportBody.safeParse(draft ?? "").data !== body.trim();
      await tx.execute(sql`
        update support_ticket_runs set decision = ${edited ? "edited" : "approved"}, sent_body = ${body},
          decided_by = ${userId}, decided_at = ${now.toISOString()}::timestamptz
        where id = ${runId}`);
      return { ok: true, ...done, number, edited, kind };
    });
  } catch (e) {
    if (e instanceof Refused) return { ok: false, error: e.reason };
    throw e;
  }
}

/** Falso = não há sugestão esperando. Um UPDATE só: trava apenas a investigação. */
export async function rejectSuggestion(runId: string, userId: string, now: Date): Promise<boolean> {
  const rows = await getDb().execute(sql`
    update support_ticket_runs set decision = 'rejected', decided_by = ${userId},
      decided_at = ${now.toISOString()}::timestamptz
    where id = ${runId} and status = 'done' and decision = 'waiting'
    returning id`);
  return rows.length > 0;
}
