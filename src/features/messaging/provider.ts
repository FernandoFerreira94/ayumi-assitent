import { eq, sql, type SQL } from "drizzle-orm";
import { getDb, type Tx } from "@/db/client";
import { tenants, whatsappMetaAccounts } from "@/db/schema";
import { adminFromEnv, type WaState } from "./evolution-admin";
import { messagingForInstance } from "./evolution";
import type { MessagingPort } from "./port";

type Db = ReturnType<typeof getDb>;

/** O que cada salão precisa para falar pelo WhatsApp: o provedor escolhido e as credenciais dele. */
export type WaTenant = {
  id: string;
  provider: "evolution" | "meta";
  instance: string | null;
  /** Token cifrado (`writeToken`); só é decifrado na hora de enviar. */
  meta: { phoneNumberId: string; accessToken: string } | null;
};

const waTenantColumns = {
  id: tenants.id,
  provider: tenants.whatsappProvider,
  instance: tenants.whatsappInstance,
  phoneNumberId: whatsappMetaAccounts.phoneNumberId,
  accessToken: whatsappMetaAccounts.accessToken,
};

function toWaTenant(r: {
  id: string;
  provider: string;
  instance: string | null;
  phoneNumberId: string | null;
  accessToken: string | null;
}): WaTenant {
  return {
    id: r.id,
    provider: r.provider === "meta" ? "meta" : "evolution",
    instance: r.instance,
    meta: r.phoneNumberId && r.accessToken ? { phoneNumberId: r.phoneNumberId, accessToken: r.accessToken } : null,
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
  return t.provider === "meta" ? t.meta !== null : t.instance !== null;
}

/** Mesma regra de `isWhatsAppConnected`, para `where` de listas e contagens sobre `tenants`. */
export const waConnectedSql: SQL = sql`(
  (${tenants.whatsappProvider} = 'evolution' and ${tenants.whatsappInstance} is not null)
  or (${tenants.whatsappProvider} = 'meta' and exists (
    select 1 from ${whatsappMetaAccounts} where ${whatsappMetaAccounts.tenantId} = ${tenants.id}
  ))
)`;

/** Porta do salão (só dele: nunca o WhatsApp de outro); null se não houver WhatsApp conectado ou configurado. */
export async function messagingForTenant(t: WaTenant, env = process.env): Promise<MessagingPort | null> {
  if (t.provider === "evolution") return t.instance ? messagingForInstance(t.instance, env) : null;
  return null; // Meta: ligado na Tarefa 7
}

/** O salão dono de uma instância da Evolution (o webhook traduz uma vez na entrada); null se nenhum. */
export async function tenantIdByInstance(instance: string): Promise<string | null> {
  const [r] = await getDb().select({ id: tenants.id }).from(tenants).where(eq(tenants.whatsappInstance, instance));
  return r?.id ?? null;
}

/** Administração do WhatsApp de um salão (estado, número, desconectar), qualquer que seja o provedor. */
export interface TenantWaAdmin {
  state(): Promise<WaState>;
  number(): Promise<string | null>;
  disconnect(): Promise<void>;
}

/** null = sem como administrar (Evolution sem configuração no ambiente; Meta, até a Tarefa 7). */
export function adminForTenant(t: WaTenant, env = process.env): TenantWaAdmin | null {
  if (t.provider !== "evolution") return null;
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
