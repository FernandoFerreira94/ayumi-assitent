import { and, eq, inArray, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants, whatsappMetaAccounts, whatsappMetaTemplates } from "@/db/schema";
import { notifyAdmins } from "@/features/admin/alerts";
import { templateAlert } from "@/features/admin/alerts-text";
import { sendToAll } from "@/features/push/core";
import type { PushPayload, PushPort } from "@/features/push/port";
import { errCode, log } from "@/lib/log";
import type { OfficialProvider } from "./official-account";
import { keyOfTemplate, TEMPLATES, UTILITY_KEYS } from "./templates";

/** Eventos da conta na Meta (modelo, número, desconexão), tirados do corpo do webhook. */
export type MetaEvent = { wabaId: string } & (
  | { type: "template"; name: string; status: string; category: string | null; reason: string | null }
  | { type: "category"; name: string; category: string }
  | { type: "removed"; reason: string | null }
  | { type: "reconnected" }
);

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : null);
const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function toEvent(entryId: string | null, field: string | null, value: Obj): MetaEvent | null {
  const event = str(value.event);
  // Em PARTNER_REMOVED o `entry.id` não é a conta do salão: ela vem em `waba_info`
  const wabaId = event === "PARTNER_REMOVED" ? str(obj(value.waba_info)?.waba_id) : entryId;
  if (!wabaId) return null;
  const name = str(value.message_template_name);

  if (field === "message_template_status_update") {
    const reason = str(value.reason);
    return name && event
      ? {
          wabaId,
          type: "template",
          name,
          status: event,
          category: str(value.message_template_category),
          reason: reason === "NONE" ? null : reason,
        }
      : null;
  }
  if (field === "template_category_update") {
    // Sem `previous_category` é só o aviso de que a Meta ainda vai reclassificar
    const category = str(value.new_category);
    return name && category && str(value.previous_category) ? { wabaId, type: "category", name, category } : null;
  }
  if (field === "account_update") {
    if (event === "PARTNER_REMOVED" || event === "ACCOUNT_OFFBOARDED")
      return { wabaId, type: "removed", reason: str(obj(value.disconnection_info)?.reason) };
    if (event === "ACCOUNT_RECONNECTED") return { wabaId, type: "reconnected" };
  }
  return null;
}

/** Nunca lança por formato inesperado; o que não é evento de conta é ignorado. */
export function parseMetaEvents(body: unknown): MetaEvent[] {
  const events: MetaEvent[] = [];
  for (const rawEntry of arr(obj(body)?.entry)) {
    const entry = obj(rawEntry);
    for (const rawChange of arr(entry?.changes)) {
      const change = obj(rawChange);
      const value = obj(change?.value);
      const parsed = value ? toEvent(str(entry?.id), str(change?.field), value) : null;
      if (parsed) events.push(parsed);
    }
  }
  return events;
}

/** Status da Meta em que a análise ainda não terminou. */
export const IN_REVIEW: ReadonlySet<string> = new Set(["PENDING", "IN_APPEAL"]);
/** Status em que a Meta deixa de aceitar o modelo: o dono do produto precisa saber. */
const REFUSED: ReadonlySet<string> = new Set(["REJECTED", "PAUSED", "DISABLED"]);

/** Push para os aparelhos do salão. Nunca lança: o estado já está gravado, o aviso é só aviso. */
async function pushSalon(tenantId: string, push: PushPort, payload: PushPayload): Promise<void> {
  try {
    await withTenant(tenantId, (tx) => sendToAll(tx, push, payload));
  } catch (e) {
    log("warn", "whatsapp_meta_push_failed", errCode(e));
  }
}

/** A conta da Gupshup ainda não tem tabela: recusar evita gravar na conta da Meta de um salão que já mudou de provedor. */
function assertMetaAccount(provider: OfficialProvider): void {
  if (provider !== "meta") throw new Error("wa_provider_unsupported");
}

/** Grava que a Meta encerrou o acesso. Só avisa o salão na primeira vez (o webhook se repete). */
export async function markDisconnected(
  tenantId: string,
  reason: string | null,
  push: PushPort | null,
  provider: OfficialProvider = "meta",
): Promise<void> {
  assertMetaAccount(provider);
  const first = await withTenant(tenantId, (tx) =>
    tx
      .update(whatsappMetaAccounts)
      .set({ disconnectedAt: new Date(), disconnectReason: reason })
      .where(and(eq(whatsappMetaAccounts.tenantId, tenantId), isNull(whatsappMetaAccounts.disconnectedAt)))
      .returning({ id: whatsappMetaAccounts.tenantId }),
  );
  if (first.length && push)
    await pushSalon(tenantId, push, {
      title: "O WhatsApp parou de enviar avisos",
      body: "Toque para conectar de novo em Ajustes.",
      url: "/ajustes/whatsapp",
      tag: "whatsapp-oficial",
    });
}

/** Um push só, quando a Meta já decidiu os avisos de utilidade; a marca no banco impede repetir. */
export async function notifyTemplatesDone(tenantId: string, push: PushPort | null, provider: OfficialProvider = "meta"): Promise<void> {
  assertMetaAccount(provider);
  if (!push) return;
  const first = await withTenant(tenantId, async (tx) => {
    const rows = await tx
      .select({ status: whatsappMetaTemplates.status })
      .from(whatsappMetaTemplates)
      .where(and(eq(whatsappMetaTemplates.tenantId, tenantId), inArray(whatsappMetaTemplates.key, UTILITY_KEYS)));
    if (rows.length < UTILITY_KEYS.length || rows.some((r) => IN_REVIEW.has(r.status))) return false;
    const marked = await tx
      .update(whatsappMetaAccounts)
      .set({ templatesNotifiedAt: new Date() })
      .where(and(eq(whatsappMetaAccounts.tenantId, tenantId), isNull(whatsappMetaAccounts.templatesNotifiedAt)))
      .returning({ id: whatsappMetaAccounts.tenantId });
    return marked.length > 0;
  });
  if (first)
    await pushSalon(tenantId, push, {
      title: "A Meta terminou de analisar seus avisos",
      body: "Toque para ver quais já podem sair.",
      url: "/ajustes/whatsapp",
      tag: "whatsapp-oficial",
    });
}

/** Grava o novo estado de um modelo; devolve true se a Meta passou a recusar (mudou de estado agora). */
async function applyTemplate(tenantId: string, e: Extract<MetaEvent, { type: "template" | "category" }>): Promise<boolean> {
  const key = keyOfTemplate(e.name);
  if (!key) return false;
  const expected = TEMPLATES[key].category;
  return withTenant(tenantId, async (tx) => {
    const mine = and(eq(whatsappMetaTemplates.tenantId, tenantId), eq(whatsappMetaTemplates.key, key));
    const [old] = await tx.select().from(whatsappMetaTemplates).where(mine);
    if (e.type === "category") {
      // Sem linha ainda, a conferência do worker traz a categoria certa
      if (!old || old.category === e.category) return false;
      await tx.update(whatsappMetaTemplates).set({ category: e.category, updatedAt: new Date() }).where(mine);
      return e.category !== expected;
    }
    const state = { status: e.status, category: e.category ?? old?.category ?? expected, rejectedReason: e.reason };
    await tx
      .insert(whatsappMetaTemplates)
      .values({ tenantId, key, ...state })
      .onConflictDoUpdate({
        target: [whatsappMetaTemplates.tenantId, whatsappMetaTemplates.key],
        set: { ...state, updatedAt: new Date() },
      });
    return REFUSED.has(e.status) && old?.status !== e.status;
  });
}

/** Aplica no banco os eventos da conta. Conta que nenhum salão usa é ignorada. */
export async function applyMetaEvents(events: MetaEvent[], push: PushPort | null, provider: OfficialProvider = "meta"): Promise<void> {
  assertMetaAccount(provider);
  for (const e of events) {
    const owners = await getDb()
      .select({ id: tenants.id })
      .from(whatsappMetaAccounts)
      .innerJoin(tenants, eq(tenants.id, whatsappMetaAccounts.tenantId))
      .where(and(eq(whatsappMetaAccounts.wabaId, e.wabaId), eq(tenants.whatsappProvider, provider)));
    for (const { id } of owners) {
      if (e.type === "removed") await markDisconnected(id, e.reason, push, provider);
      else if (e.type === "reconnected")
        await withTenant(id, (tx) =>
          tx
            .update(whatsappMetaAccounts)
            .set({ disconnectedAt: null, disconnectReason: null })
            .where(eq(whatsappMetaAccounts.tenantId, id)),
        );
      else {
        // Sem nome de salão: o push passa pelos servidores da Apple/Google
        if ((await applyTemplate(id, e)) && push) await notifyAdmins(push, templateAlert(e.name));
        await notifyTemplatesDone(id, push, provider);
      }
    }
  }
}
