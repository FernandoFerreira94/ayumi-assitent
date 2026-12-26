import "server-only";
import { and, eq, lt, sql } from "drizzle-orm";
import { withTenant } from "@/db/client";
import { whatsappGupshupAccounts } from "@/db/schema";
import { readToken, writeToken } from "@/features/google/token-crypto";
import { errCode, log } from "@/lib/log";
import { gupshupCall, GupshupError } from "./gupshup-api";
import { MessagingTransientError } from "./port";

type Env = Record<string, string | undefined>;

const HOUR = 3_600_000;
/** O token do app vale 24h; pedimos 1 min a menos para não passar do máximo deles. */
const TOKEN_TTL_MS = 24 * HOUR - 60_000;
/** Trocar com folga mantém no máximo 2 tokens ativos (o limite deles é 3 por app). */
const RENEW_BEFORE_MS = 2 * HOUR;
/** Token recém-trocado não é descartado por um 401 atrasado, senão cada envio em curso pediria outro. */
const MIN_AGE_TO_DROP_MS = 10 * 60_000;

/** Falha ao obter o token: nada saiu. `status` é o da resposta da Gupshup, quando houve uma (0 = rede). */
export class GupshupTokenError extends MessagingTransientError {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message, true);
  }
}

/** O token guardado, se ainda tem folga e decifra; null = precisa trocar. */
async function usable(row: { appToken: string | null; appTokenExpiresAt: Date | null }, now: Date): Promise<string | null> {
  if (!row.appTokenExpiresAt || row.appTokenExpiresAt.getTime() - now.getTime() < RENEW_BEFORE_MS) return null;
  return readToken(row.appToken).catch(() => null);
}

/** Token do salão, trocado quando faltam menos de 2h. null = sem conta ou sem token geral. */
export async function appToken(
  tenantId: string,
  now: Date,
  deps: { fetchImpl?: typeof fetch; env?: Env } = {},
): Promise<string | null> {
  const general = (deps.env ?? process.env).GUPSHUP_PARTNER_TOKEN;
  if (!general) return null;
  const mine = eq(whatsappGupshupAccounts.tenantId, tenantId);
  const columns = {
    appId: whatsappGupshupAccounts.appId,
    appToken: whatsappGupshupAccounts.appToken,
    appTokenExpiresAt: whatsappGupshupAccounts.appTokenExpiresAt,
  };
  try {
    const [seen] = await withTenant(tenantId, (tx) => tx.select(columns).from(whatsappGupshupAccounts).where(mine));
    if (!seen) return null;
    const current = await usable(seen, now);
    if (current) return current;

    // Única chamada externa dentro de transação: a trava impede app e worker de pedirem dois tokens ao mesmo tempo
    return await withTenant(tenantId, async (tx) => {
      await tx.execute(sql`set local lock_timeout = '3s'`);
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`gupshup-token:${tenantId}`}))`);
      // Relê depois da trava: quem esperou usa o token que o outro acabou de gravar
      const [row] = await tx.select(columns).from(whatsappGupshupAccounts).where(mine);
      if (!row) return null;
      const fresh = await usable(row, now);
      if (fresh) return fresh;
      const expiry = now.getTime() + TOKEN_TTL_MS;
      const reply = await gupshupCall<{ token?: string } | null>(
        {
          method: "POST",
          path: `/partner/app/${encodeURIComponent(row.appId)}/token`,
          token: `Bearer ${general}`,
          form: { name: `bubbly-${now.getTime()}`, expiry: String(expiry) },
        },
        deps.fetchImpl,
      );
      if (!reply?.token) throw new MessagingTransientError("gupshup_token_empty", true);
      await tx
        .update(whatsappGupshupAccounts)
        .set({ appToken: await writeToken(reply.token), appTokenExpiresAt: new Date(expiry) })
        .where(mine);
      return reply.token;
    });
  } catch (e) {
    if (e instanceof MessagingTransientError) throw e;
    // Falha que não é da Gupshup (banco, cifra) não aparece em lugar nenhum se não for registrada aqui
    if (!(e instanceof GupshupError)) log("warn", "gupshup_token_failed", errCode(e));
    // Sem token nada saiu: o envio volta para a fila. Erro do banco não é repassado (leva os parâmetros da consulta)
    throw e instanceof GupshupError ? new GupshupTokenError(e.message, e.status) : new GupshupTokenError("gupshup_token");
  }
}

/** Depois de um 401: descarta o token guardado, se ele tiver mais de 10 min. */
export async function dropAppToken(tenantId: string, now: Date): Promise<void> {
  // A idade sai do vencimento; a condição no próprio UPDATE não apaga um token que outro processo acabou de gravar
  const expiresBefore = new Date(now.getTime() - MIN_AGE_TO_DROP_MS + TOKEN_TTL_MS);
  await withTenant(tenantId, (tx) =>
    tx
      .update(whatsappGupshupAccounts)
      .set({ appToken: null, appTokenExpiresAt: null })
      .where(and(eq(whatsappGupshupAccounts.tenantId, tenantId), lt(whatsappGupshupAccounts.appTokenExpiresAt, expiresBefore))),
  );
}

/** Vencimento do token geral, lido do `exp` do JWT; null se não der para ler. */
export function partnerTokenExpiry(env: Env = process.env): Date | null {
  const payload = env.GUPSHUP_PARTNER_TOKEN?.split(".")[1];
  if (!payload) return null;
  try {
    const exp: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"))?.exp;
    return typeof exp === "number" ? new Date(exp * 1000) : null;
  } catch {
    return null;
  }
}
