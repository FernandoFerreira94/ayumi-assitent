"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { messagingForInstance } from "@/features/messaging/evolution";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { acceptProof, dismissProof, listOpenProofs, requestDifference, type OpenProof } from "./core";

const idInput = z.string().uuid();

async function portOf(tenantId: string) {
  const [t] = await getDb()
    .select({ instance: tenants.whatsappInstance })
    .from(tenants)
    .where(eq(tenants.id, tenantId));
  return t?.instance ? messagingForInstance(t.instance) : null;
}

function refresh() {
  revalidatePath("/agenda");
  revalidatePath("/agendamentos");
  revalidatePath("/pendencias");
  revalidatePath("/financeiro");
}

/** Alerta ao abrir o app: comprovantes que esperam a decisão da profissional. */
export async function loadOpenProofs(): Promise<ActionResult<OpenProof[]>> {
  const { tenantId } = await requireTenant();
  try {
    return ok(await withTenant(tenantId, (tx) => listOpenProofs(tx)));
  } catch {
    return fail("UNKNOWN");
  }
}

export async function acceptProofAction(id: string): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const p = idInput.safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    const r = await acceptProof(tenantId, p.data, await portOf(tenantId));
    if (r.ok) refresh();
    return r;
  } catch {
    return fail("UNKNOWN");
  }
}

export async function requestDifferenceAction(id: string): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const p = idInput.safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    const r = await requestDifference(tenantId, p.data, await portOf(tenantId));
    refresh();
    return r;
  } catch {
    return fail("UNKNOWN");
  }
}

export async function dismissProofAction(id: string): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = writable;
  const p = idInput.safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    return await dismissProof(tenantId, p.data);
  } catch {
    return fail("UNKNOWN");
  }
}
