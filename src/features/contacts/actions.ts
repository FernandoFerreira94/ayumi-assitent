"use server";

import { revalidatePath } from "next/cache";
import { withTenant } from "@/db/client";
import { fail, ok, type ActionResult } from "@/lib/errors";
import { requireTenant } from "@/lib/tenant";
import { canAs, ownAgendaId } from "@/features/team/permissions";
import { calendarProfessionalId } from "@/features/team/professional-server";
import { writableOrReadOnly } from "@/lib/writable";
import { allInScope } from "@/features/clients/all-in-scope";
import { scopeFor } from "@/features/clients/scope";
import { GoogleAuthError } from "@/features/google/calendar";
import { googleAccessToken } from "@/features/google/server";
import { importClients, markExisting, type Preview } from "./core";
import { fetchGoogleContacts, fetchGooglePeople } from "./google";
import { applyGoogleChoice, syncGoogleContacts } from "./google-sync";
import type { Warning } from "./google-sync-rules";
import { normalize, parseContactsFile, type Parsed } from "./parse";
import { deviceInput, googleChoiceInput, importInput, MAX_FILE_BYTES } from "./schema";
import { recordImport } from "./share";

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
  // A profissional usa a conta Google dela; gerente não usa a da dona
  const own = me.role === "professional" ? me.professionalId : null;
  if (!own && !canAs(me, "salon.settings")) return fail("FORBIDDEN");
  const { tenantId } = me;
  try {
    const token = await googleAccessToken(own ?? (await calendarProfessionalId(me)));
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
  const me = await writableOrReadOnly();
  if (!me.ok) return fail("ACCOUNT_READ_ONLY");
  const { tenantId } = me;
  const p = importInput.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  try {
    const { list, source } = p.data;
    const createdBy = ownAgendaId(me) ?? null;
    const r = await withTenant(tenantId, async (tx) => {
      const done = await importClients(tx, tenantId, list, createdBy, source);
      // Na mesma transação: o salão vê o que ela compartilhou junto com os clientes
      if (createdBy) await recordImport(tx, createdBy, done.created, new Date());
      return done;
    });
    revalidatePath("/clientes");
    return ok(r);
  } catch {
    return fail("UNKNOWN");
  }
}

type GoogleCheck = { warnings: Warning[]; autoUpdated: number };
const NOTHING: GoogleCheck = { warnings: [], autoUpdated: 0 };

/**
 * Checagem do vínculo com o Google ao abrir Clientes (roda por trás da tela). Nunca falha para a tela: sem Google,
 * sem permissão de contatos, token expirado ou rede fora = nada a mostrar. Conta só leitura não checa.
 */
export async function checkGoogleContacts(): Promise<ActionResult<GoogleCheck>> {
  // Só leitura: nem chama o Google (não grava vínculo nem mostra aviso que não daria para resolver)
  const writable = await writableOrReadOnly();
  if (!writable.ok) return ok(NOTHING);
  const { tenantId } = writable;
  try {
    const token = await googleAccessToken(await calendarProfessionalId(writable));
    if (!token) return ok(NOTHING);
    const people = await fetchGooglePeople(token);
    const r = await withTenant(tenantId, async (tx) =>
      syncGoogleContacts(tx, people, true, await scopeFor(tx, writable)),
    );
    if (r.autoUpdated > 0) revalidatePath("/clientes");
    return ok(r);
  } catch (e) {
    if (!(e instanceof GoogleAuthError)) {
      console.error("google_contacts_check_failed", { tenantId, error: e instanceof Error ? e.message : String(e) });
    }
    return ok(NOTHING);
  }
}

/** Atualizar ou Manter em um ou mais avisos da checagem. */
export async function resolveGoogleChanges(raw: unknown): Promise<ActionResult<{ done: number }>> {
  const writable = await writableOrReadOnly();
  if (!writable.ok) return fail("ACCOUNT_READ_ONLY");
  const p = googleChoiceInput.safeParse(raw);
  if (!p.success) return fail("VALIDATION");
  try {
    const done = await withTenant(writable.tenantId, async (tx) => {
      if (!(await allInScope(tx, writable, p.data.map((c) => c.clientId)))) return null;
      let n = 0;
      for (const c of p.data) if (await applyGoogleChoice(tx, c)) n++;
      return n;
    });
    if (done === null) return fail("FORBIDDEN");
    revalidatePath("/clientes");
    return ok({ done });
  } catch {
    return fail("UNKNOWN");
  }
}
