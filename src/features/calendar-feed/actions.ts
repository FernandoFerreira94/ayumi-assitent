"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { withTenant } from "@/db/client";
import { icloudCalendars, professionals } from "@/db/schema";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs } from "@/features/team/permissions";
import { calendarProfessionalId } from "@/features/team/professional-server";
import { writableOrReadOnly } from "@/lib/writable";
import { normalizeIcloudUrl } from "./icloud";
import { clearIcloudEvents, clearOrphanIcloudEvents } from "./icloud-import";
import { IcloudFetchError, readIcloud, resetIcloudThrottle, storeIcloudRead } from "./icloud-server";
import type { IcloudCalendarView } from "./icloud-view";
import { hashToken, newToken } from "./token";

async function baseUrl() {
  if (process.env.BETTER_AUTH_URL) return process.env.BETTER_AUTH_URL.replace(/\/$/, "");
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return `${h.get("x-forwarded-proto") ?? "https"}://${host}`;
}

/**
 * Gera o link (ou troca por um novo: o antigo para na hora). O link só é mostrado agora.
 * O link é da profissional do login (owner/admin sem profissional ligada: a padrão do salão).
 */
export async function createCalendarLink(): Promise<ActionResult<{ url: string }>> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  try {
    const professionalId = await calendarProfessionalId(me);
    if (!canAs(me, "calendar.own", professionalId)) return fail("FORBIDDEN");
    const token = newToken();
    await withTenant(tenantId, (tx) =>
      tx
        .update(professionals)
        .set({ calendarTokenHash: hashToken(token), calendarFetchedAt: null })
        .where(eq(professionals.id, professionalId)),
    );
    return ok({ url: `${await baseUrl()}/api/calendar/${token}.ics` });
  } catch {
    return fail("UNKNOWN");
  }
}

export async function disableCalendarLink(): Promise<ActionResult> {
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  try {
    const professionalId = await calendarProfessionalId(me);
    if (!canAs(me, "calendar.own", professionalId)) return fail("FORBIDDEN");
    await withTenant(tenantId, (tx) =>
      tx
        .update(professionals)
        .set({ calendarTokenHash: null, calendarFetchedAt: null })
        .where(eq(professionals.id, professionalId)),
    );
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

/** O iPhone já leu o link? O sheet pergunta enquanto espera a assinatura. */
export async function calendarLinkStatus(): Promise<ActionResult<{ subscribed: boolean }>> {
  const me = await requireTenant();
  const { tenantId } = me;
  try {
    const professionalId = await calendarProfessionalId(me);
    const [row] = await withTenant(tenantId, (tx) =>
      tx
        .select({ on: professionals.calendarTokenHash, at: professionals.calendarFetchedAt })
        .from(professionals)
        .where(eq(professionals.id, professionalId)),
    );
    return ok({ subscribed: !!row?.on && !!row.at });
  } catch {
    return fail("UNKNOWN");
  }
}

export async function setCalendarHideNames(hide: boolean): Promise<ActionResult> {
  const parsed = z.boolean().safeParse(hide);
  if (!parsed.success) return fail("VALIDATION");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  try {
    const professionalId = await calendarProfessionalId(me);
    if (!canAs(me, "calendar.own", professionalId)) return fail("FORBIDDEN");
    await withTenant(tenantId, (tx) =>
      tx.update(professionals).set({ calendarHideNames: parsed.data }).where(eq(professionals.id, professionalId)),
    );
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

const ICLOUD_ERR = {
  not_found: "ICLOUD_NOT_FOUND",
  failed: "ICLOUD_FAILED",
  too_big: "ICLOUD_TOO_BIG",
  not_calendar: "ICLOUD_LINK_INVALID",
} as const;

/** Quantos calendários do iCloud um estúdio pode ligar (Pessoal, Trabalho, …). */
const ICLOUD_MAX = 10;

/**
 * Liga mais um calendário do iPhone: valida o link, lê uma vez (se falhar, não salva) e grava.
 * O mesmo link de novo só lê de novo. Devolve o nome lido do calendário e quantos eventos vieram.
 */
export async function saveIcloudCalendar(raw: string): Promise<ActionResult<IcloudCalendarView>> {
  const p = z.string().max(1000).safeParse(raw);
  const url = p.success ? normalizeIcloudUrl(p.data) : null;
  if (!url) return fail("ICLOUD_LINK_INVALID", "url");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // iCloud é do salão (tabela icloud_calendars, por estúdio): fica com quem mexe nos ajustes do salão
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  try {
    const read = await readIcloud(url);
    const view = await withTenant(tenantId, async (tx) => {
      const existing = await tx.select({ id: icloudCalendars.id, url: icloudCalendars.url }).from(icloudCalendars);
      const same = existing.find((c) => c.url === url);
      if (!same && existing.length >= ICLOUD_MAX) return null;
      const id =
        same?.id ??
        (await tx.insert(icloudCalendars).values({ tenantId, url }).returning({ id: icloudCalendars.id }))[0].id;
      const count = await storeIcloudRead(tx, tenantId, id, read);
      return { id, name: read.name, eventCount: count, syncedAt: new Date().toISOString(), syncError: null };
    });
    if (!view) return fail("ICLOUD_LIMIT");
    resetIcloudThrottle(tenantId);
    revalidateAgenda();
    return ok(view);
  } catch (e) {
    return fail(e instanceof IcloudFetchError ? ICLOUD_ERR[e.kind] : "UNKNOWN");
  }
}

/** Para de ler um calendário do iPhone (ou todos, sem `id`) e tira da agenda o que veio dele. */
export async function removeIcloudCalendar(id?: string): Promise<ActionResult> {
  const p = z.string().uuid().optional().safeParse(id);
  if (!p.success) return fail("VALIDATION");
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  // iCloud é do salão (tabela icloud_calendars, por estúdio): fica com quem mexe nos ajustes do salão
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  try {
    await withTenant(tenantId, async (tx) => {
      if (p.data) {
        // o cascade de blocks.icloud_calendar_id tira os eventos dele
        await tx.delete(icloudCalendars).where(eq(icloudCalendars.id, p.data));
        await clearOrphanIcloudEvents(tx);
      } else {
        await tx.delete(icloudCalendars);
        await clearIcloudEvents(tx);
      }
    });
    revalidateAgenda();
    return ok();
  } catch {
    return fail("UNKNOWN");
  }
}

function revalidateAgenda() {
  revalidatePath("/agenda");
  revalidatePath("/calendario");
  revalidatePath("/vagas");
}
