import { and, eq, sql, type SQL } from "drizzle-orm";
import { getDb, withTenant, type Tx } from "@/db/client";
import { readToken } from "@/features/google/token-crypto";
import { tenants, whatsappMetaAccounts, whatsappMetaTemplates } from "@/db/schema";
import { adminFromEnv, type WaState } from "./evolution-admin";
import { messagingForInstance } from "./evolution";
import { metaMessaging } from "./meta";
import { metaAdmin } from "./meta-admin";
import { meteredPort } from "./metered";
import { MessagingTransientError, type MessagingPort } from "./port";
import { isSendable } from "./templates";
import { reserveUsage, settleUsage } from "./usage";
import { isWindowOpen, lastInboundAt } from "./window";

type Db = ReturnType<typeof getDb>;

/** O que cada salão precisa para falar pelo WhatsApp: o provedor escolhido e as credenciais dele. */
export type WaTenant = {
  id: string;
  provider: "evolution" | "meta" | "gupshup";
  instance: string | null;
  /** Token cifrado (`writeToken`); só é decifrado na hora de enviar. */
  meta: { phoneNumberId: string; wabaId: string | null; accessToken: string; disconnectedAt: Date | null } | null;
};

const waTenantColumns = {
  id: tenants.id,
  provider: tenants.whatsappProvider,
  instance: tenants.whatsappInstance,
  phoneNumberId: whatsappMetaAccounts.phoneNumberId,
  wabaId: whatsappMetaAccounts.wabaId,
  accessToken: whatsappMetaAccounts.accessToken,
  disconnectedAt: whatsappMetaAccounts.disconnectedAt,
};

/** Provedor desconhecido não cai na Evolution: o salão enviaria pelo caminho errado. */
function toProvider(value: string): WaTenant["provider"] {
  if (value === "evolution" || value === "meta" || value === "gupshup") return value;
  throw new Error("wa_provider_unknown");
}

function toWaTenant(r: {
  id: string;
  provider: string;
  instance: string | null;
  phoneNumberId: string | null;
  wabaId: string | null;
  accessToken: string | null;
  disconnectedAt: Date | null;
}): WaTenant {
  return {
    id: r.id,
    provider: toProvider(r.provider),
    instance: r.instance,
    meta: r.phoneNumberId && r.accessToken
        ? { phoneNumberId: r.phoneNumberId, wabaId: r.wabaId, accessToken: r.accessToken, disconnectedAt: r.disconnectedAt }
        : null,
  };
}

export async function loadWaTenant(db: Db | Tx, tenantId: string): Promise<WaTenant | null> {
  const [r] = await db
    .select(waTenantColumns)
    .from(tenants)
    .leftJoin(whatsappMetaAccounts, eq(whatsappMetaAccounts.tenantId, tenants.id))
    .where(eq(tenants.id, tenantId));
  return r ? toWaTenant(r) : null;
}

/** Para o worker: os salões que passam em `where` (ex.: ativos e com a chave da rotina ligada). */
export async function loadWaTenants(db: Db | Tx, where?: SQL): Promise<WaTenant[]> {
  const rows = await db
    .select(waTenantColumns)
    .from(tenants)
    .leftJoin(whatsappMetaAccounts, eq(whatsappMetaAccounts.tenantId, tenants.id))
    .where(where);
  return rows.map(toWaTenant);
}

export function isWhatsAppConnected(t: WaTenant): boolean {
  if (t.provider === "gupshup") return false;
  return t.provider === "meta" ? t.meta !== null : t.instance !== null;
}

/** Mesma regra de `isWhatsAppConnected`, para `where` de listas e contagens sobre `tenants`. */
export const waConnectedSql: SQL = sql`(
  (${tenants.whatsappProvider} = 'evolution' and ${tenants.whatsappInstance} is not null)
  or (${tenants.whatsappProvider} = 'meta' and exists (
    select 1 from ${whatsappMetaAccounts} where ${whatsappMetaAccounts.tenantId} = ${tenants.id}
  ))
)`;

/** Só no gupshup o envio é pago pela Bubbly; na Evolution e na Meta ele não gasta saldo. */
export const paidByBubbly = (provider: WaTenant["provider"]) => provider === "gupshup";

/** Põe a conferência de saldo na porta quando é a Bubbly que paga o envio. */
export function chargedPort(t: Pick<WaTenant, "id" | "provider">, port: MessagingPort): MessagingPort {
  if (!paidByBubbly(t.provider)) return port;
  return meteredPort(port, { reserve: (kind) => reserveUsage(t.id, kind, new Date()), settle: settleUsage });
}

/** Porta do salão (só dele: nunca o WhatsApp de outro); null se não houver WhatsApp conectado ou configurado. */
export async function messagingForTenant(t: WaTenant, env = process.env): Promise<MessagingPort | null> {
  const port = await providerPort(t, env);
  return port && chargedPort(t, port);
}

/** A porta do provedor do salão, sem a conferência de saldo. */
async function providerPort(t: WaTenant, env: NodeJS.ProcessEnv): Promise<MessagingPort | null> {
  if (t.provider === "evolution") return t.instance ? messagingForInstance(t.instance, env) : null;
  // Gupshup ainda sem adaptador: sem porta, e a instância antiga da Evolution não vale
  if (t.provider === "gupshup") return null;
  // Meta: só com a chave geral ligada e a versão da Graph API configurada (senão o salão fica sem porta)
  const graphVersion = env.META_GRAPH_VERSION;
  if (env.WHATSAPP_META_ENABLED !== "1" || !graphVersion || !t.meta || t.meta.disconnectedAt) return null;
  const accessToken = await readToken(t.meta.accessToken).catch(() => null);
  if (!accessToken) return null;
  return metaMessaging({
    graphVersion,
    phoneNumberId: t.meta.phoneNumberId,
    accessToken,
    // Falha do banco aqui não é recusa da Meta: o envio volta para a fila em vez de subir erro sem classe
    windowOpen: async (to) => {
      try {
        return isWindowOpen(await withTenant(t.id, (tx) => lastInboundAt(tx, t.id, to)), new Date());
      } catch {
        throw new MessagingTransientError("window_lookup", true);
      }
    },
    templateReady: async (kind) => {
      try {
        const [row] = await withTenant(t.id, (tx) =>
          tx
            .select({ status: whatsappMetaTemplates.status, category: whatsappMetaTemplates.category })
            .from(whatsappMetaTemplates)
            .where(and(eq(whatsappMetaTemplates.tenantId, t.id), eq(whatsappMetaTemplates.key, kind))),
        );
        return isSendable(kind, row);
      } catch {
        throw new MessagingTransientError("template_lookup", true);
      }
    },
  });
}

/**
 * O salão dono de uma instância da Evolution (o webhook traduz uma vez na entrada); null se nenhum.
 * Salão que migrou para a Meta e ainda guarda a instância antiga não conta: a Evolution não fala mais por ele.
 */
export async function tenantIdByInstance(instance: string): Promise<string | null> {
  const [r] = await getDb()
    .select({ id: tenants.id })
    .from(tenants)
    .where(and(eq(tenants.whatsappInstance, instance), eq(tenants.whatsappProvider, "evolution")));
  return r?.id ?? null;
}

/**
 * O salão dono de um número da Meta (`phone_number_id` do webhook); null se nenhum.
 * Só conta quem está no provedor Meta: conta que ficou para trás depois de voltar à Evolution não processa.
 */
export async function tenantIdByPhoneNumberId(phoneNumberId: string): Promise<string | null> {
  const [r] = await getDb()
    .select({ id: tenants.id })
    .from(whatsappMetaAccounts)
    .innerJoin(tenants, eq(tenants.id, whatsappMetaAccounts.tenantId))
    .where(and(eq(whatsappMetaAccounts.phoneNumberId, phoneNumberId), eq(tenants.whatsappProvider, "meta")));
  return r?.id ?? null;
}

/** Administração do WhatsApp de um salão (estado, número, desconectar), qualquer que seja o provedor. */
export interface TenantWaAdmin {
  state(): Promise<WaState>;
  number(): Promise<string | null>;
  disconnect(): Promise<void>;
}

/** Administração do salão na Meta. O token é decifrado só na hora de usar; a flag geral não é exigida (desconectar sempre pode). */
function metaAdminForTenant(t: WaTenant, env: NodeJS.ProcessEnv): TenantWaAdmin | null {
  const graphVersion = env.META_GRAPH_VERSION;
  if (!t.meta || !graphVersion) return null;
  const account = t.meta;
  const evo = adminFromEnv(env);
  const build = async (readable: boolean) =>
    metaAdmin({
      graphVersion,
      // Token que não decifra: não há como falar com a Meta, mas o salão ainda precisa poder ser desconectado
      wabaId: readable ? account.wabaId : null,
      phoneNumberId: account.phoneNumberId,
      accessToken: readable ? ((await readToken(account.accessToken).catch(() => null)) ?? "") : "",
      deleteAccount: () =>
        withTenant(t.id, async (tx) => {
          await tx.delete(whatsappMetaAccounts).where(eq(whatsappMetaAccounts.tenantId, t.id));
        }),
      legacyEvolution: evo && t.instance ? { admin: evo, instance: t.instance } : undefined,
    });
  return {
    // A Meta já encerrou o acesso: não há o que perguntar a ela
    state: async () => (account.disconnectedAt ? "close" : (await build(true)).state()),
    number: async () => (await build(true)).number(),
    disconnect: async () => {
      const token = await readToken(account.accessToken).catch(() => null);
      await (await build(!!token)).disconnect();
    },
  };
}

/** null = sem como administrar (Evolution sem configuração no ambiente; Meta sem versão da Graph API). */
export function adminForTenant(t: WaTenant, env = process.env): TenantWaAdmin | null {
  if (t.provider === "meta") return metaAdminForTenant(t, env);
  if (t.provider === "gupshup") return null;
  const admin = adminFromEnv(env);
  if (!admin) return null;
  const instance = t.instance;
  return {
    state: async () => (instance ? admin.state(instance) : "none"),
    number: async () => (instance ? admin.number(instance) : null),
    disconnect: async () => {
      if (!instance) return;
      await admin.logout(instance).catch(() => undefined);
      await admin.remove(instance);
    },
  };
}

/** Desconecta o WhatsApp do salão (exclusão/limpeza de conta). Sem administração disponível, não faz nada. */
export async function disconnectTenantWa(t: WaTenant): Promise<void> {
  await adminForTenant(t)?.disconnect();
}
