import { and, eq } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { tenants, whatsappGupshupAccounts } from "@/db/schema";
import type { PushPort } from "@/features/push/port";
import { errCode, log } from "@/lib/log";
import { gupshupCall, GupshupError } from "./gupshup-api";
import { submitGupshupTemplates, syncGupshupTemplates } from "./gupshup-templates";
import { appToken, dropAppToken, GupshupTokenError } from "./gupshup-token";
import { markDisconnected, notifyTemplatesDone } from "./meta-events";
import { waConnectedSql } from "./provider";

type Salon = { tenantId: string; appId: string };

const enabled = () => process.env.WHATSAPP_GUPSHUP_ENABLED === "1";

/** Salões com a ligação de pé, do mais antigo para o mais novo. */
const connectedSalons = (): Promise<Salon[]> =>
  getDb()
    .select({ tenantId: tenants.id, appId: whatsappGupshupAccounts.appId })
    .from(tenants)
    .innerJoin(whatsappGupshupAccounts, eq(whatsappGupshupAccounts.tenantId, tenants.id))
    .where(and(eq(tenants.whatsappProvider, "gupshup"), waConnectedSql))
    .orderBy(whatsappGupshupAccounts.connectedAt, tenants.id);

/**
 * Uma leitura na Partner API com o token do salão. Em 401 só o token do app é descartado, sem desconectar: um token
 * geral vencido derrubaria todos os salões de uma vez.
 */
async function withAppToken<T>(salon: Salon, now: Date, fetchImpl: typeof fetch | undefined, request: (token: string) => Promise<T>) {
  try {
    const token = await appToken(salon.tenantId, now, { fetchImpl });
    if (!token) throw new GupshupTokenError("gupshup_no_token");
    return await request(token);
  } catch (e) {
    if (e instanceof GupshupError && e.status === 401)
      await dropAppToken(salon.tenantId, now).catch((x) => log("warn", "gupshup_token_drop_failed", errCode(x)));
    throw e;
  }
}

const read = <T>(salon: Salon, path: string, token: string, fetchImpl?: typeof fetch) =>
  gupshupCall<T | null>({ method: "GET", path: `/partner/app/${encodeURIComponent(salon.appId)}${path}`, token }, fetchImpl);

type WabaFields = { phoneQuality?: string; accountStatus?: string };

async function syncOne(salon: Salon, token: string, push: PushPort | null, fetchImpl?: typeof fetch) {
  const { tenantId, appId } = salon;
  const reply = await read<WabaFields & { wabaInfo?: WabaFields }>(salon, "/waba/info", token, fetchImpl);
  const info = reply?.wabaInfo ?? reply;
  if (info?.accountStatus === "BANNED") return markDisconnected(tenantId, "BANNED", push, "gupshup");
  const quality = info?.phoneQuality;
  if (quality)
    await withTenant(tenantId, (tx) =>
      tx.update(whatsappGupshupAccounts).set({ quality }).where(eq(whatsappGupshupAccounts.tenantId, tenantId)),
    );
  await submitGupshupTemplates(tenantId, { appId, token }, fetchImpl);
  await syncGupshupTemplates(tenantId, { appId, token }, fetchImpl);
  await notifyTemplatesDone(tenantId, push, "gupshup");
}

/** Conferência do worker: o que o webhook ou a conexão perderam. A falha de um salão não para os outros. */
export async function runGupshupSync(
  push: PushPort | null,
  now: Date,
  fetchImpl?: typeof fetch,
): Promise<{ checked: number; failed: number }> {
  const run = { checked: 0, failed: 0 };
  if (!enabled()) return run;
  for (const salon of await connectedSalons()) {
    run.checked++;
    try {
      await withAppToken(salon, now, fetchImpl, (token) => syncOne(salon, token, push, fetchImpl));
    } catch (e) {
      run.failed++;
      // A mensagem da Gupshup só tem método, caminho e códigos; a dos outros erros pode trazer dado pessoal
      const detail = e instanceof GupshupError || e instanceof GupshupTokenError ? { call: e.message } : errCode(e);
      log("warn", "gupshup_sync_failed", { tenantId: salon.tenantId, ...detail });
    }
  }
  return run;
}

/**
 * Saldo em US$ da carteira da Bubbly, lido pelo primeiro salão conectado (a carteira é uma só). null = não há como
 * saber: chave desligada, nenhum salão ou resposta sem número. Falha da chamada é repassada.
 */
export async function gupshupWalletBalance(now: Date, fetchImpl?: typeof fetch): Promise<number | null> {
  if (!enabled()) return null;
  const [salon] = await connectedSalons();
  if (!salon) return null;
  const reply = await withAppToken(salon, now, fetchImpl, (token) =>
    read<{ walletResponse?: { currentBalance?: unknown } }>(salon, "/wallet/balance", token, fetchImpl),
  );
  const raw = reply?.walletResponse?.currentBalance;
  // `Number("")` e `Number(null)` dariam 0, que dispararia o aviso sem saldo lido
  if (typeof raw !== "number" && !(typeof raw === "string" && raw.trim())) return null;
  const usd = Number(raw);
  return Number.isFinite(usd) ? usd : null;
}
