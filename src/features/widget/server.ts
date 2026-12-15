import "server-only";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { apiTokens } from "@/db/schema";
import { allowIp, allowToken } from "@/features/atalhos/rate";
import { activeTokenByHash, clientIp, loadRows, markTokenUsed } from "@/features/atalhos/server";
import { bearerToken, hashApiToken, newApiToken, tokenLast4 } from "@/features/atalhos/token";
import { membershipOf } from "@/features/team/membership";
import { listProfessionals } from "@/features/team/core";
import { addDays, dayRange, todayStr } from "@/lib/dates";
import { errInfo, log } from "@/lib/log";
import { buildWidgetPayload } from "./core";

export const MAX_WIDGET_TOKENS = 3;

type Me = { tenantId: string; userId: string };

/**
 * Emite uma chave de widget para o login (escopo `widget`). Trava por usuário para duas emissões ao mesmo tempo
 * não passarem do limite; as mais antigas além de `MAX_WIDGET_TOKENS` são desligadas. Devolve a chave só aqui.
 */
export async function issueWidgetToken(me: Me): Promise<string> {
  const token = newApiToken();
  await withTenant(me.tenantId, async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${me.userId}))`);
    await tx.insert(apiTokens).values({
      tenantId: me.tenantId,
      userId: me.userId,
      name: "Widget",
      scope: "widget",
      tokenHash: hashApiToken(token),
      last4: tokenLast4(token),
    });
    const active = await tx
      .select({ id: apiTokens.id })
      .from(apiTokens)
      .where(
        and(
          eq(apiTokens.userId, me.userId),
          eq(apiTokens.scope, "widget"),
          isNull(apiTokens.revokedAt),
          isNull(apiTokens.pairingExpiresAt),
        ),
      )
      .orderBy(desc(apiTokens.createdAt), desc(apiTokens.id));
    for (const old of active.slice(MAX_WIDGET_TOKENS))
      await tx.update(apiTokens).set({ revokedAt: sql`now()` }).where(eq(apiTokens.id, old.id));
  });
  return token;
}

/** Desliga uma chave de widget. Só a dona dela (mesmo usuário e estúdio) consegue. */
export async function revokeWidgetToken(me: Me, token: string): Promise<void> {
  await withTenant(me.tenantId, (tx) =>
    tx
      .update(apiTokens)
      .set({ revokedAt: sql`now()` })
      .where(
        and(
          eq(apiTokens.tokenHash, hashApiToken(token)),
          eq(apiTokens.userId, me.userId),
          eq(apiTokens.scope, "widget"),
          isNull(apiTokens.revokedAt),
        ),
      ),
  );
}

const HEADERS = { "Cache-Control": "private, no-store, max-age=0", "X-Robots-Tag": "noindex, nofollow" };
const json = (status: number, body: unknown) => Response.json(body, { status, headers: HEADERS });
const off = () => json(401, { erro: "desligado" });

/**
 * GET da agenda do widget: limite por IP → chave (Bearer, escopo `widget`) → limite por chave → vínculo atual do
 * login (desligado se saiu do estúdio ou a profissional foi desativada) → hoje e amanhã. Nunca loga chave nem nome.
 */
export async function handleWidget(req: Request): Promise<Response> {
  if (!allowIp(clientIp(req))) return json(429, { erro: "limite" });
  const token = bearerToken(req.headers.get("authorization"));
  if (!token) return off();
  try {
    const t = await activeTokenByHash(hashApiToken(token));
    if (!t || t.scope !== "widget" || !t.userId) return off();
    if (!allowToken(t.id)) return json(429, { erro: "limite" });
    const m = await membershipOf(t.userId);
    if (!m || m.tenantId !== t.tenantId) return off();

    // Login de profissional: só a agenda dela, sem ela desliga (nunca cai no salão todo). Dona/gerente com profissional
    // ativa: só a dela; sem profissional (ou com ela inativa): todas.
    let professionalId: string | undefined;
    if (m.role === "professional") {
      professionalId = m.professionalId ?? undefined;
      if (!professionalId) return off();
    } else if (m.professionalId) {
      const pros = await withTenant(m.tenantId, (tx) => listProfessionals(tx));
      if (pros.some((p) => p.id === m.professionalId && p.active)) professionalId = m.professionalId;
    }
    const now = new Date();
    const today = todayStr(now);
    const range: [Date, Date] = [dayRange(today)[0], dayRange(addDays(today, 1))[1]];
    const rows = await loadRows(m.tenantId, range, professionalId);
    markTokenUsed(t.id).catch((e) => log("warn", "widget_mark_failed", errInfo(e)));
    return json(200, buildWidgetPayload(rows, now));
  } catch (e) {
    log("error", "widget_failed", errInfo(e));
    return json(500, { erro: "falha" });
  }
}
