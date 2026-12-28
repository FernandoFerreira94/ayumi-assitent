"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { withTenant, type Tx } from "@/db/client";
import { clients } from "@/db/schema";
import { inClientScope, scopeFor } from "@/features/clients/scope";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { writableOrReadOnly } from "@/lib/writable";
import { giveBack, takeOver } from "./inbox";

const idInput = z.string().uuid();

/** Só quem pode ver a conversa decide quem responde nela. */
async function onConversation(clientId: string, run: (tx: Tx, tenantId: string, clientId: string, phone: string) => Promise<void>): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const id = idInput.safeParse(clientId);
  if (!id.success) return fail("VALIDATION");
  try {
    return await withTenant(me.tenantId, async (tx) => {
      if (!(await inClientScope(tx, id.data, await scopeFor(tx, me)))) return fail("FORBIDDEN");
      const [c] = await tx.select({ phone: clients.phoneE164 }).from(clients).where(eq(clients.id, id.data));
      if (!c) return fail("FORBIDDEN");
      if (!c.phone) return fail("NO_PHONE");
      await run(tx, me.tenantId, id.data, c.phone);
      return ok();
    });
  } catch (e) {
    log("error", "agenda_ai_conversation_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

export async function takeOverAction(clientId: string): Promise<ActionResult> {
  return onConversation(clientId, takeOver);
}

export async function giveBackAction(clientId: string): Promise<ActionResult> {
  return onConversation(clientId, (tx, tenantId, id, phone) => giveBack(tx, tenantId, id, phone, new Date()));
}
