import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { tenantFeatures } from "@/db/schema";

/** Recursos do salão que a dona liga e desliga (Ajustes > Recursos). */
export type Features = {
  /** Comissão automática (folha da profissional, "Este mês"). */
  commissionEnabled: boolean;
  /** Profissional vê todas as clientes do salão (desligado: só as que atendeu ou cadastrou). */
  professionalSeesAllClients: boolean;
};

/** Sem linha em `tenant_features`: tudo desligado, igual ao salão de antes. */
export const DEFAULT_FEATURES: Features = { commissionEnabled: false, professionalSeesAllClients: false };

/** Recursos do salão ativo (RLS: `withTenant`). */
export async function getFeatures(tx: Tx): Promise<Features> {
  const [row] = await tx
    .select({
      commissionEnabled: tenantFeatures.commissionEnabled,
      professionalSeesAllClients: tenantFeatures.professionalSeesAllClients,
    })
    .from(tenantFeatures);
  return row ?? { ...DEFAULT_FEATURES };
}

/** Grava só os campos do `patch` (upsert no salão ativo); o resto fica como estava (ou no padrão). */
export async function setFeatures(tx: Tx, patch: Partial<Features>): Promise<void> {
  await tx
    .insert(tenantFeatures)
    .values({ tenantId: sql`nullif(current_setting('app.tenant_id', true), '')::uuid`, ...patch })
    .onConflictDoUpdate({ target: tenantFeatures.tenantId, set: { ...patch, updatedAt: new Date() } });
}
