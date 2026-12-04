import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Confere o cabeçalho `x-signature` do webhook do Mercado Pago ("ts=<seg>,v1=<hex>").
 * Manifesto da doc: `id:<data.id>;request-id:<x-request-id>;ts:<ts>;` (partes ausentes saem do texto;
 * data.id alfanumérico vai em minúsculas). HMAC-SHA256 com a assinatura secreta do painel.
 */
export function verifyMpSignature(input: {
  xSignature: string | null;
  xRequestId: string | null;
  dataId: string | null;
  secret: string;
  now?: Date;
  toleranceMs?: number;
}): boolean {
  const { xSignature, xRequestId, dataId, secret } = input;
  if (!xSignature || !secret) return false;
  const parts = Object.fromEntries(
    xSignature.split(",").map((p) => {
      const [k, ...v] = p.trim().split("=");
      return [k, v.join("=")];
    }),
  );
  const ts = parts.ts;
  const v1 = parts.v1;
  if (!ts || !v1 || !/^\d+$/.test(ts) || !/^[0-9a-f]+$/i.test(v1)) return false;
  // ts vem em segundos (a doc também mostra em ms em alguns exemplos): aceita os dois
  const tsMs = ts.length > 11 ? Number(ts) : Number(ts) * 1000;
  const now = (input.now ?? new Date()).getTime();
  if (Math.abs(now - tsMs) > (input.toleranceMs ?? 10 * 60_000)) return false;
  let manifest = "";
  if (dataId) manifest += `id:${/^[a-z0-9]+$/i.test(dataId) ? dataId.toLowerCase() : dataId};`;
  if (xRequestId) manifest += `request-id:${xRequestId};`;
  manifest += `ts:${ts};`;
  const expected = createHmac("sha256", secret).update(manifest).digest();
  const got = Buffer.from(v1, "hex");
  return got.length === expected.length && timingSafeEqual(got, expected);
}
