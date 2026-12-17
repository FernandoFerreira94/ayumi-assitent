import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { isUuid } from "@/lib/uuid";

const TTL_MS = 10 * 60_000;
const key = () => process.env.BETTER_AUTH_SECRET ?? "";
const b64url = (b: Buffer) => b.toString("base64url");
const mac = (payload: string) => b64url(createHmac("sha256", key()).update(`mp-oauth:${payload}`).digest());

/** `state` do OAuth: estabelecimento + validade + nonce, assinado (ninguém conecta a conta em outro estabelecimento). */
export function signState(tenantId: string, now = new Date()): string {
  const payload = `${tenantId}.${now.getTime() + TTL_MS}.${b64url(randomBytes(12))}`;
  return `${payload}.${mac(payload)}`;
}

export function readState(state: string | null, now = new Date()): { tenantId: string } | null {
  if (!state || !key()) return null;
  const i = state.lastIndexOf(".");
  if (i < 0) return null;
  const payload = state.slice(0, i);
  const sig = Buffer.from(state.slice(i + 1));
  const want = Buffer.from(mac(payload));
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return null;
  const [tenantId, exp] = payload.split(".");
  if (!isUuid(tenantId) || !(Number(exp) > now.getTime())) return null;
  return { tenantId };
}

/** PKCE S256: o verificador fica num cookie httpOnly; o desafio vai na URL. */
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = b64url(randomBytes(48));
  return { verifier, challenge: b64url(createHash("sha256").update(verifier).digest()) };
}

/**
 * `state` do OAuth do painel (conta que recebe as assinaturas): quem é o admin + validade + nonce, assinado.
 * O prefixo do MAC é outro, então um `state` de estabelecimento não vale aqui, nem o contrário.
 */
const macAdmin = (payload: string) =>
  b64url(createHmac("sha256", key()).update(`mp-billing-oauth:${payload}`).digest());

export function signAdminState(userId: string, now = new Date()): string {
  const payload = `${b64url(Buffer.from(userId))}.${now.getTime() + TTL_MS}.${b64url(randomBytes(12))}`;
  return `${payload}.${macAdmin(payload)}`;
}

export function readAdminState(state: string | null, now = new Date()): { userId: string } | null {
  if (!state || !key()) return null;
  const i = state.lastIndexOf(".");
  if (i < 0) return null;
  const payload = state.slice(0, i);
  const sig = Buffer.from(state.slice(i + 1));
  const want = Buffer.from(macAdmin(payload));
  if (sig.length !== want.length || !timingSafeEqual(sig, want)) return null;
  const [id, exp] = payload.split(".");
  if (!id || !(Number(exp) > now.getTime())) return null;
  return { userId: Buffer.from(id, "base64url").toString() };
}
