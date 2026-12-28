"use server";

import { sql } from "drizzle-orm";
import { after } from "next/server";
import { getDb } from "@/db/client";
import { applyReservedGrant } from "@/features/billing/trial-grant";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireSession } from "@/lib/session";

/** Marca a entrada como feita (ou pulada) para não aparecer de novo, nem em outro aparelho. */
export async function finishOnboarding(): Promise<ActionResult> {
  const session = await requireSession();
  try {
    const rows = await getDb().execute<{ tenant_id: string }>(
      sql`update memberships set onboarding_done_at = coalesce(onboarding_done_at, now()) where user_id = ${session.user.id}
          returning tenant_id`,
    );
    // Quem pulou o telefone ainda recebe os dias reservados para o e-mail
    for (const { tenant_id } of rows) after(() => applyReservedGrant(tenant_id));
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
