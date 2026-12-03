import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { tenantFeatures } from "@/db/schema";

/** Recursos do salão que a dona liga e desliga (Ajustes > Recursos). */
export type Features = {
  /** Comissão automática (folha da profissional, "Este mês"). */
  commissionEnabled: boolean;
  /** Profissional vê todas as clientes do salão (desligado: só as que atendeu ou cadastrou). */
  professionalSeesAllClients: boolean;
  /** Calendário do salão: o Google e o link do iPhone da dona recebem os atendimentos de todas (padrão ligado). */
  ownerCalendarAll: boolean;
};

/** Sem linha em `tenant_features`: os recursos novos desligados e o calendário do salão ligado (§ Task 9). */
export const DEFAULT_FEATURES: Features = {
  commissionEnabled: false,
  professionalSeesAllClients: false,
  ownerCalendarAll: true,
};

/** O salão ativo da transação (`withTenant` grava em `app.tenant_id`). */
const activeTenant = sql`nullif(current_setting('app.tenant_id', true), '')::uuid`;

/**
 * Recursos do salão ativo. Além do RLS (`withTenant`), filtra pelo salão ativo explicitamente: chamado por quem
 * passa por cima do RLS (dono do banco num script ou no worker), não devolve a linha de outro salão.
 */
export async function getFeatures(tx: Tx): Promise<Features> {
  const [row] = await tx
    .select({
      commissionEnabled: tenantFeatures.commissionEnabled,
      professionalSeesAllClients: tenantFeatures.professionalSeesAllClients,
      ownerCalendarAll: tenantFeatures.ownerCalendarAll,
    })
    .from(tenantFeatures)
    .where(sql`${tenantFeatures.tenantId} = ${activeTenant}`);
  return row ?? { ...DEFAULT_FEATURES };
}

/** Grava só os campos do `patch` (upsert no salão ativo); o resto fica como estava (ou no padrão). */
export async function setFeatures(tx: Tx, patch: Partial<Features>): Promise<void> {
  await tx
    .insert(tenantFeatures)
    .values({ tenantId: activeTenant, ...patch })
    .onConflictDoUpdate({ target: tenantFeatures.tenantId, set: { ...patch, updatedAt: new Date() } });
}
