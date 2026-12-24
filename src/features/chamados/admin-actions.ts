"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { logAdminAccess } from "@/features/admin/audit";
import { requireAdmin } from "@/features/admin/guard";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { supportBody } from "@/features/support/rules";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { isUuid } from "@/lib/uuid";
import { pushTargets, teamRetry, teamWrite, type ManualKind } from "./admin-write";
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
