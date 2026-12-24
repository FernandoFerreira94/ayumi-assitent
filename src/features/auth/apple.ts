import "server-only";
import { createPrivateKey, sign } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { readToken } from "@/features/google/token-crypto";
import { parseP8 } from "@/features/push/apns";
import { errCode, log } from "@/lib/log";

export const APPLE_ORIGIN = "https://appleid.apple.com";

/** A Apple aceita no máximo 6 meses para o segredo de cliente. */
const SECRET_TTL_SEC = 180 * 86_400;

export type AppleConfig = { clientId: string; teamId: string; keyId: string; key: string };

/** null = login com a Apple desligado: falta variável ou a chave .p8 não serve para assinar. */
export function appleConfig(env: NodeJS.ProcessEnv = process.env): AppleConfig | null {
  const clientId = env.APPLE_CLIENT_ID;
  const teamId = env.APPLE_TEAM_ID;
  const keyId = env.APPLE_SIGNIN_KEY_ID;
  const key = parseP8(env.APPLE_SIGNIN_KEY);
  if (!clientId || !teamId || !keyId || !key) return null;
  try {
    createPrivateKey(key);
  } catch {
    // Chave colada pela metade: melhor esconder o botão que derrubar o servidor na partida
    return null;
  }
  return { clientId, teamId, keyId, key };
}

const b64url = (v: string | Buffer) => Buffer.from(v).toString("base64url");

/** O "client secret" da Apple é um JWT ES256 assinado por nós. */
export function appleClientSecret(c: AppleConfig, nowSec = Math.floor(Date.now() / 1000)): string {
  const header = { alg: "ES256", kid: c.keyId };
  const claims = { iss: c.teamId, iat: nowSec, exp: nowSec + SECRET_TTL_SEC, aud: APPLE_ORIGIN, sub: c.clientId };
  const input = `${b64url(JSON.stringify(header))}.${b64url(JSON.stringify(claims))}`;
  const signature = sign("sha256", Buffer.from(input), { key: c.key, dsaEncoding: "ieee-p1363" });
  return `${input}.${b64url(signature)}`;
}

export async function revokeAppleToken(
  c: AppleConfig,
  token: string,
  hint: "refresh_token" | "access_token",
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchImpl(`${APPLE_ORIGIN}/auth/revoke`, {
    method: "POST",
    body: new URLSearchParams({
      client_id: c.clientId,
      client_secret: appleClientSecret(c),
      token,
      token_type_hint: hint,
    }),
    // Sem prazo, a Apple fora do ar seguraria a exclusão da conta
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error(`apple_revoke_${res.status}`);
}

/** Revoga o acesso de uma pessoa (excluir conta, exigência da Apple). Nunca lança: a exclusão segue mesmo sem rede. */
export async function revokeAppleOfUser(userId: string): Promise<void> {
  const config = appleConfig();
  if (!config) return;
  try {
    const rows = await getDb().execute<{ refresh: string | null; access: string | null }>(sql`
      select "refreshToken" as refresh, "accessToken" as access from account
      where "userId" = ${userId} and "providerId" = 'apple'`);
    for (const r of rows) {
      const refresh = await readToken(r.refresh).catch(() => null);
      const token = refresh ?? (await readToken(r.access).catch(() => null));
      if (!token) continue;
      await revokeAppleToken(config, token, refresh ? "refresh_token" : "access_token");
    }
  } catch (e) {
    log("warn", "apple_revoke_failed", errCode(e));
  }
}
