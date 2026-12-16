import "server-only";
import { randomInt } from "node:crypto";
import { eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants, whatsappMetaAccounts } from "@/db/schema";
import { writeToken } from "@/features/google/token-crypto";
import { graphCall, MetaGraphError } from "@/features/messaging/meta-graph";
import { submitTemplates, syncTemplates, type MetaAccount } from "@/features/messaging/meta-templates";

type Env = Record<string, string | undefined>;
export type ConnectInput = { code: string; wabaId: string; phoneNumberId?: string };
export type ConnectResult = "ok" | "not_finished" | "number_in_use";

type Phone = {
  id: string;
  display_phone_number?: string;
  verified_name?: string;
  quality_rating?: string;
  is_on_biz_app?: boolean;
};

/**
 * O `waba_id` e o número vêm do navegador e podem ser trocados: só vale o que o token daquele `code` consegue ler.
 * Sem número certo (nenhum, ou mais de um sem pista), a dona precisa terminar na Meta.
 */
function choosePhone(phones: Phone[], wanted?: string): Phone | null {
  const informed = phones.find((p) => p.id === wanted);
  if (informed) return informed;
  const onApp = phones.filter((p) => p.is_on_biz_app);
  if (onApp.length === 1) return onApp[0];
  return phones.length === 1 ? phones[0] : null;
}

function warn(step: string, e: unknown) {
  // Só a mensagem do MetaGraphError é segura (sem token, `code` nem telefone)
  console.error("[whatsapp] conectar", step, e instanceof MetaGraphError ? e.message : (e as Error)?.name);
}

async function numberTaken(tenantId: string, phoneNumberId: string): Promise<boolean> {
  const [other] = await getDb()
    .select({ tenantId: whatsappMetaAccounts.tenantId })
    .from(whatsappMetaAccounts)
    .where(eq(whatsappMetaAccounts.phoneNumberId, phoneNumberId));
  return !!other && other.tenantId !== tenantId;
}

async function saveConnection(account: typeof whatsappMetaAccounts.$inferInsert): Promise<void> {
  // Pelo dono do banco: app_user não pode trocar o provedor em `tenants`
  await getDb().transaction(async (tx) => {
    const [t] = await tx.select({ provider: tenants.whatsappProvider }).from(tenants).where(eq(tenants.id, account.tenantId));
    await tx.insert(whatsappMetaAccounts).values(account).onConflictDoUpdate({ target: whatsappMetaAccounts.tenantId, set: account });
    await tx
      .update(tenants)
      // Quem vinha do QR code paga por aniversário na Meta: volta desligado para a dona escolher
      .set({ whatsappProvider: "meta", ...(t?.provider === "evolution" ? { birthdayAutoSend: false } : {}) })
      .where(eq(tenants.id, account.tenantId));
  });
}

/** Passos que podem falhar sem desfazer a conexão: o worker tenta de novo. */
async function afterConnect(a: MetaAccount, onApp: boolean, fetchImpl: typeof fetch): Promise<void> {
  try {
    await submitTemplates(a, fetchImpl);
    await syncTemplates(a, fetchImpl);
  } catch (e) {
    warn("templates", e);
  }
  if (!onApp) return;
  try {
    for (const sync_type of ["smb_app_state_sync", "history"]) {
      await graphCall(
        { graphVersion: a.graphVersion, token: a.token, method: "POST", path: `/${a.phoneNumberId}/smb_app_data`, body: { messaging_product: "whatsapp", sync_type } },
        fetchImpl,
      );
    }
    await withTenant(a.tenantId, (tx) =>
      tx.update(whatsappMetaAccounts).set({ appSyncedAt: new Date() }).where(eq(whatsappMetaAccounts.tenantId, a.tenantId)),
    );
  } catch (e) {
    warn("smb_app_data", e);
  }
}

export async function connectMeta(
  tenantId: string,
  input: ConnectInput,
  deps: { fetchImpl?: typeof fetch; env?: Env } = {},
): Promise<ConnectResult> {
  const env = deps.env ?? process.env;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const { META_GRAPH_VERSION: graphVersion, META_APP_ID: appId, META_APP_SECRET: appSecret } = env;
  if (!graphVersion || !appId || !appSecret) throw new Error("meta_not_configured");
  const waba = encodeURIComponent(input.wabaId);

  let token: string;
  let phone: Phone;
  let pin: string | null = null;
  try {
    const auth = await graphCall<{ access_token?: string }>(
      { graphVersion, method: "GET", path: "/oauth/access_token", query: { client_id: appId, client_secret: appSecret, code: input.code } },
      fetchImpl,
    );
    if (!auth.access_token) return "not_finished";
    token = auth.access_token;
    const list = await graphCall<{ data?: Phone[] }>(
      { graphVersion, token, method: "GET", path: `/${waba}/phone_numbers`, query: { fields: "id,display_phone_number,verified_name,quality_rating,is_on_biz_app" } },
      fetchImpl,
    );
    const chosen = choosePhone(list.data ?? [], input.phoneNumberId);
    if (!chosen) return "not_finished";
    phone = chosen;
    if (await numberTaken(tenantId, phone.id)) return "number_in_use";
    // Número que está no app (coexistência) já vem registrado; registrar de novo o tiraria do celular
    if (!phone.is_on_biz_app) {
      pin = String(randomInt(0, 1_000_000)).padStart(6, "0");
      await graphCall(
        { graphVersion, token, method: "POST", path: `/${encodeURIComponent(phone.id)}/register`, body: { messaging_product: "whatsapp", pin } },
        fetchImpl,
      );
    }
    await graphCall({ graphVersion, token, method: "POST", path: `/${waba}/subscribed_apps` }, fetchImpl);
  } catch (e) {
    if (!(e instanceof MetaGraphError)) throw e;
    warn("meta", e);
    return "not_finished";
  }

  await saveConnection({
    tenantId,
    wabaId: input.wabaId,
    phoneNumberId: phone.id,
    displayPhone: phone.display_phone_number ?? null,
    verifiedName: phone.verified_name ?? null,
    quality: phone.quality_rating ?? null,
    accessToken: await writeToken(token),
    registerPin: pin ? await writeToken(pin) : null,
    connectedAt: new Date(),
    disconnectedAt: null,
    disconnectReason: null,
    appSyncedAt: null,
    templatesNotifiedAt: null,
  });
  await afterConnect({ tenantId, wabaId: input.wabaId, phoneNumberId: phone.id, token, graphVersion }, !!phone.is_on_biz_app, fetchImpl);
  return "ok";
}
