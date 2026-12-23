import "server-only";
import { createPrivateKey, sign } from "node:crypto";
import { parseP8 } from "@/features/push/apns";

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
