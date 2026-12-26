"use server";

import { z } from "zod";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { searchData, type FoundData } from "./data-core";

const query = z.string().max(200);

/** Clientes e serviços para a lupa (prancha 13). */
export async function searchDataAction(raw: string): Promise<ActionResult<FoundData>> {
  const me = await requireTenant();
  const q = query.safeParse(raw);
  if (!q.success) return fail("VALIDATION");
  try {
    return ok(await withTenant(me.tenantId, (tx) => searchData(tx, me, q.data)));
  } catch {
    return fail("UNKNOWN");
  }
}
