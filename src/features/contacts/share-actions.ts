"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { withTenant } from "@/db/client";
import { professionals } from "@/db/schema";
import { sendToAll } from "@/features/push/core";
import { pushFromEnv } from "@/features/push/webpush";
import { membersOf } from "@/features/team/membership";
import { canAs } from "@/features/team/permissions";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { isUuid } from "@/lib/uuid";
import { writableOrReadOnly } from "@/lib/writable";
import { markDecision, markRequested, shareOf, type Share } from "./share";

/** A dona pede os clientes de uma profissional. O aviso no celular vai só para os logins dela. */
export async function requestContacts(professionalId: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "team.terms")) return fail("FORBIDDEN");
  if (!isUuid(professionalId)) return fail("VALIDATION");
  const { tenantId, userId } = me;
  const logins = new Set(
    (await membersOf(tenantId))
      .filter((m) => m.role === "professional" && m.professionalId === professionalId)
      .map((m) => m.userId),
  );
  const refused = await withTenant(tenantId, async (tx) => {
    const [pro] = await tx
      .select({ id: professionals.id })
      .from(professionals)
      .where(and(eq(professionals.id, professionalId), eq(professionals.active, true)));
    if (!pro) return "NOT_FOUND" as const;
    if (!logins.size) return "NO_LOGIN" as const;
    return (await markRequested(tx, professionalId, userId, new Date())) ? null : ("TOO_SOON" as const);
  });
  if (refused) return fail(refused);

  // Depois do commit: falha de aviso não desfaz o pedido (ele também aparece no sino dela)
  const port = pushFromEnv();
  if (port) {
    try {
      await withTenant(tenantId, (tx) =>
        sendToAll(
          tx,
          port,
          {
            title: "O salão pediu seus clientes",
            body: "Toque para escolher ou recusar",
            url: "/clientes?trazer=1",
            tag: `contatos-${professionalId}`,
          },
          logins,
        ),
      );
    } catch (e) {
      log("warn", "contact_share_notify_failed", errCode(e));
    }
  }
  revalidatePath("/equipe");
  return ok();
}

async function decide(status: "declined" | "stopped"): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { professionalId } = me;
  if (me.role !== "professional" || !professionalId) return fail("FORBIDDEN");
  await withTenant(me.tenantId, (tx) => markDecision(tx, professionalId, status, new Date()));
  revalidatePath("/clientes");
  revalidatePath("/perfil");
  return ok();
}

export async function declineContacts(): Promise<ActionResult> {
  return decide("declined");
}

export async function stopSharing(): Promise<ActionResult> {
  return decide("stopped");
}

export async function loadMyShare(): Promise<ActionResult<Share>> {
  const me = await requireTenant();
  const { professionalId } = me;
  if (me.role !== "professional" || !professionalId) return fail("FORBIDDEN");
  return ok(await withTenant(me.tenantId, (tx) => shareOf(tx, professionalId)));
}
