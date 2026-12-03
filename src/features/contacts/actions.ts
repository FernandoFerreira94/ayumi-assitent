"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs, ownAgendaId } from "@/features/team/permissions";
import { calendarProfessionalId } from "@/features/team/professional-server";
import { GoogleAuthError } from "@/features/google/calendar";
import { googleAccessToken } from "@/features/google/server";
import { importClients, markExisting, type Preview } from "./core";
import { fetchGoogleContacts } from "./google";
import { normalize, parseContactsFile, type Parsed } from "./parse";
import { deviceInput, importInput, MAX_FILE_BYTES } from "./schema";

type PreviewResult = { list: Preview; ignored: number };

async function toPreview(tenantId: string, parsed: Parsed): Promise<ActionResult<PreviewResult>> {
  const list = await withTenant(tenantId, (tx) => markExisting(tx, parsed.candidates));
  return ok({ list, ignored: parsed.ignored });
}

/** Decodifica UTF-8 ou UTF-16 (alguns exports de planilha/iOS vêm em UTF-16 com BOM). */
async function readText(file: File): Promise<string> {
  const buf = new Uint8Array(await file.arrayBuffer());
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf);
  if (buf[0] === 0xfe && buf[1] === 0xff) return new TextDecoder("utf-16be").decode(buf);
  return new TextDecoder("utf-8").decode(buf);
}

export async function previewFromFile(fd: FormData): Promise<ActionResult<PreviewResult>> {
  const { tenantId } = await requireTenant();
  const file = fd.get("file");
  if (!(file instanceof File) || file.size === 0) return fail("VALIDATION", "file");
  if (file.size > MAX_FILE_BYTES) return fail("FILE_TOO_LARGE", "file");
  try {
    return await toPreview(tenantId, parseContactsFile(file.name, await readText(file)));
  } catch {
    return fail("UNKNOWN");
  }
}

export async function previewFromGoogle(): Promise<ActionResult<PreviewResult>> {
  const me = await requireTenant();
  if (!canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  try {
    const token = await googleAccessToken(await calendarProfessionalId(me));
    if (!token) return fail("GOOGLE_EXPIRED");
    return await toPreview(tenantId, await fetchGoogleContacts(token));
  } catch (e) {
    return fail(e instanceof GoogleAuthError ? "GOOGLE_EXPIRED" : "NETWORK");
  }
}

/** Agenda do celular (app da loja): só monta a prévia, nada é gravado aqui. */
export async function previewFromDevice(raw: unknown): Promise<ActionResult<PreviewResult>> {
  const { tenantId } = await requireTenant();
  const p = deviceInput.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  try {
    return await toPreview(tenantId, normalize(p.data));
  } catch {
    return fail("UNKNOWN");
  }
}

export async function importSelected(raw: unknown): Promise<ActionResult<{ created: number; skipped: number }>> {
  const me = await requireTenant();
  const { tenantId } = me;
  const p = importInput.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  try {
    const r = await withTenant(tenantId, (tx) => importClients(tx, tenantId, p.data, ownAgendaId(me) ?? null));
    revalidatePath("/clientes");
    return ok(r);
  } catch {
    return fail("UNKNOWN");
  }
}
