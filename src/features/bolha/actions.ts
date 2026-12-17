"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { errCode, log } from "@/lib/log";
import { requireTenant } from "@/lib/tenant";
import { createLinkCode, listLinks, unlinkFromApp } from "./link";

/** Só quem cuida da conta (responsável ou gerente) liga um WhatsApp ao atendimento da Bubbly. */
const canLink = (role: string) => role === "owner" || role === "admin";

/** Gera o código de 6 dígitos que a pessoa manda no WhatsApp da Bubbly para ligar o número à conta. */
export async function createBolhaLinkCode(): Promise<ActionResult<{ code: string; expiresAt: string }>> {
  const { tenantId, userId, role } = await requireTenant();
  if (!canLink(role)) return fail("FORBIDDEN");
  try {
    const r = await createLinkCode(tenantId, userId, new Date());
    if (r.status === "rate_limited") return fail("CODE_RATE_LIMITED");
    return ok({ code: r.code, expiresAt: r.expiresAt.toISOString() });
  } catch (e) {
    log("error", "bolha_link_code_failed", errCode(e));
    return fail("UNKNOWN");
  }
}

/** Números ligados, só com o final à mostra. */
export async function listBolhaLinks(): Promise<ActionResult<{ id: string; masked: string; linkedAt: string }[]>> {
  const { tenantId, role } = await requireTenant();
  if (!canLink(role)) return fail("FORBIDDEN");
  const rows = await listLinks(tenantId, new Date());
  return ok(rows.map((r) => ({ id: r.id, masked: r.masked, linkedAt: r.linkedAt.toISOString() })));
}

/** Tira o vínculo de um número (a RLS só deixa apagar o do próprio estabelecimento). */
export async function unlinkBolhaPhone(id: string): Promise<ActionResult> {
  const { tenantId, role } = await requireTenant();
  if (!canLink(role)) return fail("FORBIDDEN");
  const p = z.string().regex(/^\+\d{8,15}$/).safeParse(id);
  if (!p.success) return fail("NOT_FOUND");
  const done = await unlinkFromApp(tenantId, p.data);
  if (!done) return fail("NOT_FOUND");
  revalidatePath("/ajustes");
  return ok();
}
