import "server-only";
import { DEFAULT_MASCOT, isMascotKind, type MascotKind } from "@/components/brand/mascots";
import { sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { workingHours } from "@/db/schema";
import { getHours } from "@/features/hours/core";
import type { Day } from "@/features/hours/slots";
import { isLocale, type Locale } from "@/i18n/locales";
import { isProfileComplete, shouldEnterEntry } from "./profile";
import { ENTRY_DEFAULT_WEEK } from "./hours";

export type EntryStatus = {
  onboardingPending: boolean;
  profileComplete: boolean;
  mascot: MascotKind;
  /** Idioma escolhido pela pessoa; null = nunca escolheu. */
  locale: Locale | null;
};

/**
 * Estado da entrada: a sequência de Horários/permissões ainda não terminou (`onboardingPending`) e/ou
 * faltam os dados obrigatórios do salão (`profileComplete`). Sem vínculo, não empurra para a entrada.
 */
export async function entryStatus(userId: string): Promise<EntryStatus> {
  const rows = await getDb().execute<{
    onboarding_pending: boolean;
    owner_name: string | null;
    name: string | null;
    segments: string[] | null;
    mascot: string;
    locale: string | null;
  }>(
    sql`select
      (m.onboarding_done_at is null and m.tour_done_at is null) as onboarding_pending,
      t.owner_name,
      t.name,
      t.segments,
      m.mascot,
      m.locale
    from memberships m
    join tenants t on t.id = m.tenant_id
    where m.user_id = ${userId}
    limit 1`,
  );
  const r = rows[0];
  if (!r) return { onboardingPending: false, profileComplete: true, mascot: DEFAULT_MASCOT, locale: null };
  return {
    onboardingPending: r.onboarding_pending === true,
    mascot: isMascotKind(r.mascot) ? r.mascot : DEFAULT_MASCOT,
    locale: isLocale(r.locale) ? r.locale : null,
    profileComplete: isProfileComplete({
      ownerName: r.owner_name,
      name: r.name,
      segments: r.segments,
    }),
  };
}

/** A entrada ainda vale (passos de Horários/permissões não terminados). */
export async function onboardingPending(userId: string): Promise<boolean> {
  const s = await entryStatus(userId);
  return s.onboardingPending;
}

/** Deve abrir /primeiro-acesso: entrada incompleta ou perfil obrigatório faltando (também contas antigas). */
export async function entryPending(userId: string): Promise<boolean> {
  const s = await entryStatus(userId);
  return shouldEnterEntry(s.onboardingPending, s.profileComplete);
}

/** Expediente para a tela de Horários: o que já foi salvo, ou o padrão da entrada (seg–sex, 9h–18h, almoço 12h–13h). */
export async function entryHours(tenantId: string): Promise<Day[]> {
  return withTenant(tenantId, async (tx) => {
    const saved = await tx.select({ weekday: workingHours.weekday }).from(workingHours);
    return saved.length > 0 ? getHours(tx) : ENTRY_DEFAULT_WEEK;
  });
}
