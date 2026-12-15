"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { clients, tenants } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { todayStr } from "@/lib/dates";
import { requireTenant } from "@/lib/tenant";
import { writableOrReadOnly } from "@/lib/writable";
import { canAs } from "@/features/team/permissions";
import { ensureGift, giftBlock, parseOffer, pickBirthdayGift, type Gift } from "./birthday-gift";

const id = z.string().uuid();

/**
 * A dona abriu o Parabéns de uma cliente: autoriza o presente do ano (se a oferta estiver ligada). Só vale se a cliente faz aniversário hoje e não está
 * anonimizada (o servidor confere; o botão da tela não basta). Chamada ao abrir a
 * conversa; o texto pronto já cita o presente. Sem oferta, não faz nada (`gift: null`).
 */
export async function grantBirthdayGift(clientId: string): Promise<ActionResult<{ gift: Gift | null }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  if (!id.safeParse(clientId).success) return fail("VALIDATION", "clientId");
  try {
    const today = todayStr();
    return await withTenant(tenantId, async (tx): Promise<ActionResult<{ gift: Gift | null }>> => {
      const [c] = await tx
        .select({ birthDay: clients.birthDay, birthMonth: clients.birthMonth, anonymizedAt: clients.anonymizedAt })
        .from(clients)
        .where(eq(clients.id, clientId));
      const blocked = giftBlock(c, today);
      if (blocked) return fail(blocked);
      return ok({ gift: await ensureGift(tx, tenantId, clientId, today) });
    });
  } catch {
    return fail("UNKNOWN");
  }
}

/** Presente livre da cliente, para o selo da folha de agendar (a conta de verdade é feita ao salvar). */
export async function loadBirthdayGift(clientId: string): Promise<ActionResult<Gift | null>> {
  const { tenantId } = await requireTenant();
  if (!id.safeParse(clientId).success) return fail("VALIDATION", "clientId");
  try {
    const g = await withTenant(tenantId, (tx) => pickBirthdayGift(tx, clientId, todayStr()));
    return ok(g ? { pct: g.pct, validUntil: g.validUntil } : null);
  } catch {
    return fail("UNKNOWN");
  }
}

/**
 * Ajustes > Mensagens > Aniversário: liga ou desliga o presente e guarda o % (5 a 50) e os dias de validade (7 a 90).
 * Desligar guarda os dias e esquece o % (no banco, sem % = desligado; ao religar a tela sugere 15%). Presentes já
 * dados continuam valendo.
 */
export async function saveBirthdayOffer(input: { on: boolean; pct: string; days: string }): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  const p = z.object({ on: z.boolean(), pct: z.string().max(5), days: z.string().max(5) }).safeParse(input);
  if (!p.success) return fail("VALIDATION");
  const offer = parseOffer(p.data.pct, p.data.days);
  if (!offer) return fail("VALIDATION", "birthdayOffer");
  try {
    await withTenant(tenantId, (tx) =>
      tx
        .update(tenants)
        .set({ birthdayOfferPct: p.data.on ? offer.pct : null, birthdayOfferDays: offer.days })
        .where(eq(tenants.id, tenantId)),
    );
    revalidatePath("/ajustes", "layout");
    revalidatePath("/agenda");
    revalidatePath("/clientes");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Ajustes > Mensagens > Aniversário: liga ou desliga o link "complete seu cadastro" na 1ª mensagem de agendamento (padrão desligado). */
export async function saveProfileLink(input: { on: boolean }): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  const p = z.object({ on: z.boolean() }).safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    await withTenant(tenantId, (tx) =>
      tx.update(tenants).set({ profileLinkOn: p.data.on }).where(eq(tenants.id, tenantId)),
    );
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** Ajustes > Mensagens > Aniversário: liga ou desliga o parabéns automático das 9h (padrão desligado). */
export async function saveBirthdayAutoSend(input: { on: boolean }): Promise<ActionResult> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  if (!canAs(writable, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = writable;
  const p = z.object({ on: z.boolean() }).safeParse(input);
  if (!p.success) return fail("VALIDATION");
  try {
    await withTenant(tenantId, (tx) =>
      tx.update(tenants).set({ birthdayAutoSend: p.data.on }).where(eq(tenants.id, tenantId)),
    );
    revalidatePath("/ajustes", "layout");
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}
