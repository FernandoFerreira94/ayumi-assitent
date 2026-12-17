"use server";

import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireSession } from "@/lib/session";
import { isPageTourId, type PageTourId } from "./pages";

/** Marca o tour como visto para não reaparecer, nem em outro aparelho. */
export async function finishTour(): Promise<ActionResult> {
  const session = await requireSession();
  try {
    await getDb().execute(sql`update memberships set tour_done_at = now() where user_id = ${session.user.id}`);
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Marca uma página como já explicada. Repetir não duplica a entrada. */
export async function finishPageTour(id: PageTourId): Promise<ActionResult> {
  if (!isPageTourId(id)) return fail("VALIDATION");
  const session = await requireSession();
  try {
    await getDb().execute(
      sql`update memberships set page_tours_seen = array_append(page_tours_seen, ${id}::text)
          where user_id = ${session.user.id} and not (${id}::text = any(page_tours_seen))`,
    );
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** "Rever o tour do app": as páginas voltam a explicar na próxima visita. */
export async function resetPageTours(): Promise<ActionResult> {
  const session = await requireSession();
  try {
    await getDb().execute(sql`update memberships set page_tours_seen = '{}' where user_id = ${session.user.id}`);
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
