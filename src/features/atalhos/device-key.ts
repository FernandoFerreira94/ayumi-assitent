import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { apiTokens } from "@/db/schema";
import { type Membership, membershipOf } from "@/features/team/membership";
import type { Actor } from "@/features/team/permissions";
import { listProfessionals } from "@/features/team/core";
import { allowToken } from "./rate";
import { activeTokenByHash } from "./server";
import { hashApiToken, newApiToken, tokenLast4 } from "./token";

export type DeviceScope = "widget" | "siri";
export type Me = { tenantId: string; userId: string };
export type DeviceAccess = { tokenId: string; tenantId: string; actor: Actor; professionalId: string | undefined };

/** Por usuário e por escopo. */
export const MAX_DEVICE_TOKENS = 3;

const NAMES: Record<DeviceScope, string> = { widget: "Widget", siri: "Siri" };

/**
 * Emite uma chave de aparelho para o login. Trava por usuário e escopo para duas emissões ao mesmo tempo não
 * passarem do limite; as mais antigas além de `MAX_DEVICE_TOKENS` são desligadas. Devolve a chave só aqui.
 */
export async function issueDeviceToken(me: Me, scope: DeviceScope): Promise<string> {
  const token = newApiToken();
  await withTenant(me.tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`${me.userId}:${scope}`}))`);
    await tx.insert(apiTokens).values({
      tenantId: me.tenantId,
      userId: me.userId,
      name: NAMES[scope],
      scope,
      tokenHash: hashApiToken(token),
      last4: tokenLast4(token),
    });
    const active = await tx
      .select({ id: apiTokens.id })
      .from(apiTokens)
      .where(
        and(
          eq(apiTokens.userId, me.userId),
          eq(apiTokens.scope, scope),
          isNull(apiTokens.revokedAt),
          isNull(apiTokens.pairingExpiresAt),
        ),
      )
      .orderBy(desc(apiTokens.createdAt), desc(apiTokens.id));
    for (const old of active.slice(MAX_DEVICE_TOKENS))
      await tx.update(apiTokens).set({ revokedAt: sql`now()` }).where(eq(apiTokens.id, old.id));
  });
  return token;
}

/** Desliga uma chave de aparelho. Só a dona dela (mesmo usuário e estúdio) consegue, e só no escopo dela. */
export async function revokeDeviceToken(me: Me, scope: DeviceScope, token: string): Promise<void> {
  await withTenant(me.tenantId, (tx) =>
    tx
      .update(apiTokens)
      .set({ revokedAt: sql`now()` })
      .where(
        and(
          eq(apiTokens.tokenHash, hashApiToken(token)),
          eq(apiTokens.userId, me.userId),
          eq(apiTokens.scope, scope),
          isNull(apiTokens.revokedAt),
        ),
      ),
  );
}

/**
 * Senha trocada: desliga a Siri da pessoa em todos os aparelhos (celular perdido não segue falando a agenda). Só o
 * escopo `siri`. Roda como dono do banco, como a limpeza dos avisos em `lib/auth.ts`: o filtro é a pessoa, em
 * qualquer estúdio por onde ela passou.
 */
export async function revokeSiriKeysOfUser(userId: string): Promise<void> {
  await getDb()
    .update(apiTokens)
    .set({ revokedAt: sql`now()` })
    .where(and(eq(apiTokens.userId, userId), eq(apiTokens.scope, "siri"), isNull(apiTokens.revokedAt)));
}

/**
 * De quem é a agenda que este login vê. Login de profissional: só a dela, sem ela null (nunca cai no salão todo).
 * Dona/gerente com profissional ativa: só a dela; sem profissional (ou com ela inativa): todas (`professionalId` vazio).
 */
export async function agendaScope(m: Membership): Promise<{ professionalId?: string } | null> {
  if (m.role === "professional") return m.professionalId ? { professionalId: m.professionalId } : null;
  if (!m.professionalId) return {};
  const pros = await withTenant(m.tenantId, (tx) => listProfessionals(tx));
  return pros.some((p) => p.id === m.professionalId && p.active) ? { professionalId: m.professionalId } : {};
}

/**
 * Chave do escopo pedido → limite por chave → vínculo atual do login (null se saiu do estúdio ou a profissional foi
 * desativada) → agenda que pode ver. `"limite"` = chave válida que passou do limite. Quem chama freia por IP antes.
 */
export async function resolveDevice(token: string, scope: DeviceScope): Promise<DeviceAccess | "limite" | null> {
  const t = await activeTokenByHash(hashApiToken(token));
  if (!t || t.scope !== scope || !t.userId) return null;
  if (!allowToken(t.id)) return "limite";
  const m = await membershipOf(t.userId);
  if (!m || m.tenantId !== t.tenantId) return null;

  const agenda = await agendaScope(m);
  if (!agenda) return null;
  return {
    tokenId: t.id,
    tenantId: m.tenantId,
    actor: { role: m.role, professionalId: m.professionalId },
    professionalId: agenda.professionalId,
  };
}
