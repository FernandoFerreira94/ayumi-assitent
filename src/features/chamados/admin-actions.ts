"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { dbToolDeps } from "@/features/suporte-ia/store";
import { setTicketAgent } from "@/features/support/contact";
import { supportBody } from "@/features/support/rules";
import { fail, ok, type ActionResult, type ErrorCode } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { isUuid } from "@/lib/uuid";
import { pushTargets, teamRetry, teamWrite, type ManualKind } from "./admin-write";
import { approveSuggestion, rejectSuggestion, type DecideError } from "./agente/decide";
import { dbFindingsDeps } from "./agente/findings";
import { ticketPush } from "./texts";

const answerInput = z.object({ number: z.number().int().positive(), kind: z.enum(["reply", "ask", "resolve"]) });

/** Avisa a dona e quem abriu, nos aparelhos do salão. */
async function pushTicketNews(number: number, tenantId: string, openedBy: string | null) {
  const push = pushFromEnv();
  if (!push) return;
  const only = await pushTargets(tenantId, openedBy);
  await withTenant(tenantId, (tx) => sendToAll(tx, push, ticketPush(number), only));
}

/** Responder, pedir informação ou resolver. O push sai depois de gravado e não segura a tela. */
export async function answerTicket(input: { number: number; kind: ManualKind; body: string }): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  const p = answerInput.safeParse(input);
  if (!p.success) return fail("NOT_FOUND");
  const body = supportBody.safeParse(input.body);
  if (!body.success) return fail("VALIDATION", "body");
  const { number, kind } = p.data;
  let done;
  try {
    done = await teamWrite(number, kind, userId, body.data, new Date());
  } catch (e) {
    log("error", "ticket_answer_failed", errCode(e));
    return fail("UNKNOWN");
  }
  if (!done) return fail("TICKET_CLOSED");
  const { tenantId, openedBy } = done;
  await logAdminAccess({ userId, action: `ticket_${kind}`, target: tenantId ?? undefined });
  if (tenantId) {
    void pushTicketNews(number, tenantId, openedBy).catch((e) => log("warn", "ticket_push_failed", errCode(e)));
  }
  revalidatePath("/admin", "layout");
  return ok();
}

/** Recoloca na fila do WhatsApp um aviso que falhou. */
export async function retryTicketMessage(messageId: string): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  if (!isUuid(messageId)) return fail("NOT_FOUND");
  let done;
  try {
    done = await teamRetry(messageId, new Date());
  } catch (e) {
    log("error", "ticket_retry_failed", errCode(e));
    return fail("UNKNOWN");
  }
  if (!done) return fail("NOT_FOUND");
  if (done === "not_waiting") return fail("TICKET_NOT_WAITING");
  await logAdminAccess({ userId, action: "ticket_retry", target: done.tenantId ?? undefined });
  revalidatePath("/admin", "layout");
  return ok();
}

const DECIDE_CODE: Record<DecideError, ErrorCode> = {
  gone: "NOT_FOUND",
  stale: "SUGGESTION_STALE",
  closed: "TICKET_CLOSED",
  fix_unavailable: "FIX_UNAVAILABLE",
};

/** Envia a sugestão do agente, como está ou editada, e faz o conserto que ela propõe. */
export async function approveSuggestionAction(input: { runId: string; body: string }): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  if (!isUuid(input.runId)) return fail("NOT_FOUND");
  const body = supportBody.safeParse(input.body);
  if (!body.success) return fail("VALIDATION", "body");
  let done;
  try {
    done = await approveSuggestion(
      { runId: input.runId, body: body.data, userId, now: new Date() },
      {
        waState: (tenantId) => dbFindingsDeps().waState(tenantId),
        sendPasswordReset: (tenantId) => dbToolDeps().sendPasswordReset(tenantId),
      },
    );
  } catch (e) {
    log("error", "ticket_agent_approve_failed", errCode(e));
    return fail("UNKNOWN");
  }
  if (!done.ok) return fail(DECIDE_CODE[done.error]);
  const { tenantId, openedBy, number, edited } = done;
  const action = edited ? "ticket_agent_edit" : "ticket_agent_approve";
  await logAdminAccess({ userId, action, target: tenantId ?? undefined });
  if (tenantId) {
    void pushTicketNews(number, tenantId, openedBy).catch((e) => log("warn", "ticket_push_failed", errCode(e)));
  }
  revalidatePath("/admin", "layout");
  return ok();
}

export async function rejectSuggestionAction(runId: string): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  if (!isUuid(runId)) return fail("NOT_FOUND");
  let done;
  try {
    done = await rejectSuggestion(runId, userId, new Date());
  } catch (e) {
    log("error", "ticket_agent_reject_failed", errCode(e));
    return fail("UNKNOWN");
  }
  if (!done) return fail("NOT_FOUND");
  await logAdminAccess({ userId, action: "ticket_agent_reject", target: runId });
  revalidatePath("/admin", "layout");
  return ok();
}

/** Liga ou desliga o agente dos chamados. */
export async function setTicketAgentAction(on: boolean): Promise<ActionResult> {
  const { userId } = await requireAdmin();
  if (typeof on !== "boolean") return fail("VALIDATION");
  try {
    await setTicketAgent(on, userId);
  } catch (e) {
    log("error", "ticket_agent_toggle_failed", errCode(e));
    return fail("UNKNOWN");
  }
  await logAdminAccess({ userId, action: on ? "ticket_agent_on" : "ticket_agent_off" });
  revalidatePath("/admin", "layout");
  return ok();
}
