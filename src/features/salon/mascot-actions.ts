"use server";

import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { isMascotKind } from "@/components/brand/mascots";
import { todayStr } from "@/lib/dates";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireSession } from "@/lib/session";
import { touchBond, type Bond } from "./mascot-bond";

/** Mascote e cores da pessoa logada; vale em qualquer aparelho em que ela entrar. */
export async function saveMascot(kind: string): Promise<ActionResult<Bond>> {
  const session = await requireSession();
  if (!isMascotKind(kind)) return fail("VALIDATION", "mascot");
  try {
    await getDb().execute(sql`update memberships set mascot = ${kind} where user_id = ${session.user.id}`);
    return ok(await touchBond(getDb(), session.user.id, todayStr()));
  } catch {
    return fail("UNKNOWN");
  }
}

/** Registra o dia de uso e devolve a intimidade com o mascote atual. */
export async function touchMascotBond(): Promise<ActionResult<Bond>> {
  const session = await requireSession();
  try {
    return ok(await touchBond(getDb(), session.user.id, todayStr()));
  } catch {
    return fail("UNKNOWN");
  }
}

export async function saveMascotFormal(formal: boolean): Promise<ActionResult> {
  const session = await requireSession();
  if (typeof formal !== "boolean") return fail("VALIDATION", "formal");
  try {
    await getDb().execute(sql`update memberships set mascot_formal = ${formal} where user_id = ${session.user.id}`);
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
