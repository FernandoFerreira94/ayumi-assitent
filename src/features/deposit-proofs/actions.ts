"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getDb, withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { messagingForInstance } from "@/features/messaging/evolution";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { noticeScope } from "@/features/push/recipients";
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

/** Quem pede e o recorte dela: profissional só os comprovantes dos atendimentos dela; dona e gerente, todos. */
async function actor() {
  const me = await requireTenant();
  return { tenantId: me.tenantId, scope: noticeScope(me) };
}

function refresh() {
  revalidatePath("/agenda");
  revalidatePath("/agendamentos");
  revalidatePath("/pendencias");
  revalidatePath("/financeiro");
}

/** Alerta ao abrir o app: comprovantes que esperam a decisão (os da profissional; dona e gerente, todos). */
export async function loadOpenProofs(): Promise<ActionResult<OpenProof[]>> {
  const { tenantId, scope } = await actor();
  try {
    return ok(await withTenant(tenantId, (tx) => listOpenProofs(tx, new Date(), scope)));
  } catch {
    return fail("UNKNOWN");
  }
}

export async function acceptProofAction(id: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const scope = noticeScope(me);
  const p = idInput.safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    const r = await acceptProof(tenantId, p.data, await portOf(tenantId), new Date(), scope);
    if (r.ok) refresh();
    return r;
  } catch {
    return fail("UNKNOWN");
  }
}

export async function requestDifferenceAction(id: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const scope = noticeScope(me);
  const p = idInput.safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    const r = await requestDifference(tenantId, p.data, await portOf(tenantId), new Date(), scope);
    refresh();
    return r;
  } catch {
    return fail("UNKNOWN");
  }
}

export async function dismissProofAction(id: string): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const scope = noticeScope(me);
  const p = idInput.safeParse(id);
  if (!p.success) return fail("VALIDATION");
  try {
    return await dismissProof(tenantId, p.data, new Date(), scope);
  } catch {
    return fail("UNKNOWN");
  }
}
