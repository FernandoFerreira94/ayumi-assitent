"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { dismissNotice } from "./core";

export async function dismissPlatformNotice(id: string): Promise<ActionResult> {
  const { tenantId, userId } = await requireTenant();
  const p = z.string().uuid().safeParse(id);
  if (!p.success) return fail("NOT_FOUND");
  await withTenant(tenantId, (tx) => dismissNotice(tx, tenantId, userId, p.data));
  revalidatePath("/agenda");
  return ok();
}
