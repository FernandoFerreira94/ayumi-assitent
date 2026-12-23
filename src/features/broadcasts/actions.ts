"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { canAs } from "@/features/team/permissions";
import { cancelBroadcast, createBroadcast, previewBroadcast, setPromoConsent, whyNotListed } from "./store";
import type { Exclusion } from "./rules";
import type { Preview } from "./store";

const id = z.string().uuid();

/** Divulgação só no plano Empresa e só para quem mexe nos ajustes do salão (a dona). */
type Gate =
  { me: Awaited<ReturnType<typeof requireTenant>>; error?: undefined } | { me?: undefined; error: ActionResult<never> };
async function gate(): Promise<Gate> {
  const me = await writableOrReadOnly();
  if (!me.ok) return { error: fail("ACCOUNT_READ_ONLY") };
  if (!canAs(me, "salon.settings")) return { error: fail("FORBIDDEN") };
  const plan = await withTenant(me.tenantId, async (tx) => {
    const [t] = await tx.select({ plan: tenants.plan }).from(tenants).where(eq(tenants.id, me.tenantId));
    return t?.plan;
  });
  if (plan !== "empresa") return { error: fail("PLAN_REQUIRED") };
  return { me };
}

/** A dona marca ou desmarca "autorizou receber novidades" na ficha da cliente (origem: ela). */
export async function setClientPromoConsent(clientId: string, on: boolean): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(me, "clients.manage")) return fail("FORBIDDEN");
  if (!id.safeParse(clientId).success) return fail("VALIDATION", "clientId");
  try {
    const r = await withTenant(me.tenantId, (tx) => setPromoConsent(tx, clientId, on, "owner"));
    if (r === "not_found") return fail("CLIENT_NOT_FOUND");
    if (r === "no_phone") return fail("NO_PHONE");
    revalidatePath("/clientes");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Conferir antes de enviar: quem recebe e quantas mensagens do mês vai usar. */
export async function loadBroadcastPreview(): Promise<ActionResult<Preview>> {
  const g = await gate();
  if (!g.me) return g.error;
  try {
    return ok(await withTenant(g.me.tenantId, (tx) => previewBroadcast(tx, g.me.tenantId)));
  } catch {
    return fail("UNKNOWN");
  }
}

/** "Por que a Ana não aparece?" */
export async function explainClientExclusion(clientId: string): Promise<ActionResult<Exclusion | null>> {
  const g = await gate();
  if (!g.me) return g.error;
  if (!id.safeParse(clientId).success) return fail("VALIDATION", "clientId");
  try {
    const r = await withTenant(g.me.tenantId, (tx) => whyNotListed(tx, clientId));
    return r === "not_found" ? fail("CLIENT_NOT_FOUND") : ok(r);
  } catch {
    return fail("UNKNOWN");
  }
}

const REASON = {
  invalid_body: "BROADCAST_INVALID_BODY",
  no_recipients: "BROADCAST_NO_RECIPIENTS",
  over_quota: "BROADCAST_OVER_QUOTA",
  already_sending: "BROADCAST_ALREADY_SENDING",
} as const;

/** Enviar para as autorizadas: fixa a lista e entra na fila; o worker manda aos poucos em horário comercial. */
export async function sendBroadcast(body: string): Promise<ActionResult<{ broadcastId: string; total: number }>> {
  const g = await gate();
  if (!g.me) return g.error;
  const p = z.string().max(2000).safeParse(body);
  if (!p.success) return fail("BROADCAST_INVALID_BODY");
  try {
    const r = await withTenant(g.me.tenantId, (tx) => createBroadcast(tx, g.me.tenantId, p.data));
    if (!r.ok) return fail(REASON[r.reason]);
    return ok({ broadcastId: r.broadcastId, total: r.total });
  } catch {
    return fail("UNKNOWN");
  }
}

export async function cancelOpenBroadcast(broadcastId: string): Promise<ActionResult> {
  const g = await gate();
  if (!g.me) return g.error;
  if (!id.safeParse(broadcastId).success) return fail("VALIDATION", "broadcastId");
  try {
    await withTenant(g.me.tenantId, (tx) => cancelBroadcast(tx, broadcastId));
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
