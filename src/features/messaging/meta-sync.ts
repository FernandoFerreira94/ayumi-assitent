import { and, eq, isNull } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants, whatsappMetaAccounts } from "@/db/schema";
import { readToken } from "@/features/google/token-crypto";
import type { PushPort } from "@/features/push/port";
import { markDisconnected, notifyTemplatesDone } from "./meta-events";
import { graphCall, MetaGraphError } from "./meta-graph";
import { submitTemplates, syncTemplates, type MetaAccount } from "./meta-templates";

/** Código da Meta: token de acesso inválido ou expirado. */
const TOKEN_EXPIRED_CODE = 190;
/** Prazo da Meta para pedir os contatos e o histórico do app, contado da conexão. */
const APP_SYNC_WINDOW_MS = 24 * 3_600_000;

/** Número que está no app: pede à Meta os contatos e o histórico. As duas aceitas → `app_synced_at`. */
export async function requestAppData(a: MetaAccount, fetchImpl?: typeof fetch): Promise<void> {
  for (const sync_type of ["smb_app_state_sync", "history"]) {
    await graphCall(
      { graphVersion: a.graphVersion, token: a.token, method: "POST", path: `/${a.phoneNumberId}/smb_app_data`, body: { messaging_product: "whatsapp", sync_type } },
      fetchImpl,
    );
  }
  await withTenant(a.tenantId, (tx) =>
    tx.update(whatsappMetaAccounts).set({ appSyncedAt: new Date() }).where(eq(whatsappMetaAccounts.tenantId, a.tenantId)),
  );
}

type Account = typeof whatsappMetaAccounts.$inferSelect;

async function syncOne(row: Account, a: MetaAccount, push: PushPort | null, now: Date, fetchImpl?: typeof fetch) {
  const phone = await graphCall<{ quality_rating?: string; is_on_biz_app?: boolean }>(
    { graphVersion: a.graphVersion, token: a.token, method: "GET", path: `/${a.phoneNumberId}`, query: { fields: "quality_rating,is_on_biz_app" } },
    fetchImpl,
  );
  if (phone.quality_rating)
    await withTenant(a.tenantId, (tx) =>
      tx.update(whatsappMetaAccounts).set({ quality: phone.quality_rating }).where(eq(whatsappMetaAccounts.tenantId, a.tenantId)),
    );
  await submitTemplates(a, fetchImpl);
  await syncTemplates(a, fetchImpl);
  await notifyTemplatesDone(a.tenantId, push);
  const fresh = !!row.connectedAt && now.getTime() - row.connectedAt.getTime() < APP_SYNC_WINDOW_MS;
  if (phone.is_on_biz_app && !row.appSyncedAt && fresh) await requestAppData(a, fetchImpl);
}

/** Conferência do worker: o que o webhook ou a conexão perderam. A falha de um salão não para os outros. */
export async function runMetaSync(push: PushPort | null, now: Date, fetchImpl?: typeof fetch): Promise<{ checked: number; failed: number }> {
  const run = { checked: 0, failed: 0 };
  const graphVersion = process.env.META_GRAPH_VERSION;
  if (!graphVersion) return run;
  const rows = await getDb()
    .select({ account: whatsappMetaAccounts })
    .from(whatsappMetaAccounts)
    .innerJoin(tenants, eq(tenants.id, whatsappMetaAccounts.tenantId))
    .where(and(eq(tenants.whatsappProvider, "meta"), isNull(whatsappMetaAccounts.disconnectedAt)));
  for (const { account: row } of rows) {
    run.checked++;
    try {
      const token = await readToken(row.accessToken);
      if (!token || !row.wabaId) throw new Error("incomplete_account");
      await syncOne(row, { tenantId: row.tenantId, wabaId: row.wabaId, phoneNumberId: row.phoneNumberId, token, graphVersion }, push, now, fetchImpl);
    } catch (e) {
      run.failed++;
      console.error("[whatsapp] conferência", e instanceof MetaGraphError ? e.message : (e as Error)?.name);
      if (e instanceof MetaGraphError && (e.status === 401 || e.code === TOKEN_EXPIRED_CODE))
        await markDisconnected(row.tenantId, "TOKEN_REJECTED", push);
    }
  }
  return run;
}
