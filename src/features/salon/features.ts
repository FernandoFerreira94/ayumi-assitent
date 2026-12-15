import { sql } from "drizzle-orm";
import type { Tx } from "@/db/client";
import { tenantFeatures } from "@/db/schema";
import { periodContaining, type PayrollPeriodKind } from "@/features/payroll/period";

/** Recursos do salão que a dona liga e desliga (Ajustes > Recursos). */
export type Features = {
  /** Comissão automática (folha da profissional, "Este mês"). */
  commissionEnabled: boolean;
  /** Profissional vê todas as clientes do salão (desligado: só as que atendeu ou cadastrou). */
  professionalSeesAllClients: boolean;
  /** Calendário do salão: o Google e o link do iPhone da dona recebem os atendimentos de todas (padrão ligado). */
  ownerCalendarAll: boolean;
  /** Fechamento da equipe (0100): periodicidade e, a cada 2 semanas, a segunda de partida (YYYY-MM-DD). */
  payrollPeriod: PayrollPeriodKind;
  payrollAnchor: string | null;
};

/** Sem linha em `tenant_features`: os recursos novos desligados e o calendário do salão ligado (§ Task 9). */
export const DEFAULT_FEATURES: Features = {
  commissionEnabled: false,
  professionalSeesAllClients: false,
  ownerCalendarAll: true,
  payrollPeriod: "monthly",
  payrollAnchor: null,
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
      payrollPeriod: tenantFeatures.payrollPeriod,
      payrollAnchor: tenantFeatures.payrollAnchor,
    })
    .from(tenantFeatures)
    .where(sql`${tenantFeatures.tenantId} = ${activeTenant}`);
  return row ?? { ...DEFAULT_FEATURES };
}

/**
 * Periodicidade do fechamento da equipe. Só a quinzena (a cada 2 semanas) usa âncora: sem `anchor`, a segunda da
 * semana de `today`. Os outros períodos zeram a âncora.
 */
export async function setPayrollConfig(tx: Tx, kind: PayrollPeriodKind, anchor: string | null, today: string) {
  const payrollAnchor = kind === "biweekly" ? (anchor ?? periodContaining(today, "weekly", null).start) : null;
  await setFeatures(tx, { payrollPeriod: kind, payrollAnchor });
}

/** Grava só os campos do `patch` (upsert no salão ativo); o resto fica como estava (ou no padrão). */
export async function setFeatures(tx: Tx, patch: Partial<Features>): Promise<void> {
  await tx
    .insert(tenantFeatures)
    .values({ tenantId: activeTenant, ...patch })
    .onConflictDoUpdate({ target: tenantFeatures.tenantId, set: { ...patch, updatedAt: new Date() } });
}

/** Marcas do passo a passo da equipe (0082). Sem linha: nada respondido, visto ou dispensado. */
export type SetupFlags = { worksWithTeam: boolean; featuresSeenAt: Date | null; teamSetupDismissedAt: Date | null };

export async function getSetupFlags(tx: Tx): Promise<SetupFlags> {
  const [row] = await tx
    .select({
      worksWithTeam: tenantFeatures.worksWithTeam,
      featuresSeenAt: tenantFeatures.featuresSeenAt,
      teamSetupDismissedAt: tenantFeatures.teamSetupDismissedAt,
    })
    .from(tenantFeatures)
    .where(sql`${tenantFeatures.tenantId} = ${activeTenant}`);
  return row ?? { worksWithTeam: false, featuresSeenAt: null, teamSetupDismissedAt: null };
}

/** Grava só os campos do `patch` (upsert no salão ativo), como `setFeatures`. */
export async function setSetupFlags(tx: Tx, patch: Partial<SetupFlags>): Promise<void> {
  await tx
    .insert(tenantFeatures)
    .values({ tenantId: activeTenant, ...patch })
    .onConflictDoUpdate({ target: tenantFeatures.tenantId, set: { ...patch, updatedAt: new Date() } });
}

/** Recursos foi aberto (ou salvo): marca uma vez só, para o passo "Recursos do salão". */
export async function markFeaturesSeen(tx: Tx, now = new Date()): Promise<void> {
  await tx
    .insert(tenantFeatures)
    .values({ tenantId: activeTenant, featuresSeenAt: now })
    .onConflictDoUpdate({
      target: tenantFeatures.tenantId,
      set: { featuresSeenAt: sql`coalesce(${tenantFeatures.featuresSeenAt}, ${now.toISOString()}::timestamptz)` },
    });
}
