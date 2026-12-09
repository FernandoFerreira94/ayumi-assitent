import { eq, sql, type SQL } from "drizzle-orm";
import type { getDb, Tx } from "@/db/client";
import { tenants, whatsappMetaAccounts } from "@/db/schema";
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
