// @vitest-environment node
import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyMpSignature } from "@/features/payments/signature";

const secret = "segredo-teste";
const now = new Date("2026-12-03T14:00:00Z");
const ts = String(Math.floor(now.getTime() / 1000));
const sign = (manifest: string) => createHmac("sha256", secret).update(manifest).digest("hex");
const base = { xRequestId: "req-1", dataId: "123456", secret, now };

describe("assinatura do webhook do Mercado Pago", () => {
  it("aceita a assinatura certa", () => {
    const v1 = sign(`id:123456;request-id:req-1;ts:${ts};`);
    expect(verifyMpSignature({ ...base, xSignature: `ts=${ts},v1=${v1}` })).toBe(true);
  });

  it("recusa v1 trocado", () => {
    const v1 = sign(`id:999;request-id:req-1;ts:${ts};`);
    expect(verifyMpSignature({ ...base, xSignature: `ts=${ts},v1=${v1}` })).toBe(false);
  });

  it("recusa aviso velho (mais de 10 min)", () => {
    const old = String(Math.floor(now.getTime() / 1000) - 11 * 60);
    const v1 = sign(`id:123456;request-id:req-1;ts:${old};`);
    expect(verifyMpSignature({ ...base, xSignature: `ts=${old},v1=${v1}` })).toBe(false);
  });

  it("recusa cabeçalho ausente, sem v1 ou sem segredo", () => {
    expect(verifyMpSignature({ ...base, xSignature: null })).toBe(false);
    expect(verifyMpSignature({ ...base, xSignature: `ts=${ts}` })).toBe(false);
    const v1 = sign(`id:123456;request-id:req-1;ts:${ts};`);
    expect(verifyMpSignature({ ...base, secret: "", xSignature: `ts=${ts},v1=${v1}` })).toBe(false);
  });

  it("id alfanumérico vai em minúsculas no manifesto", () => {
    const v1 = sign(`id:abc123;request-id:req-1;ts:${ts};`);
    expect(verifyMpSignature({ ...base, dataId: "ABC123", xSignature: `ts=${ts},v1=${v1}` })).toBe(true);
  });

  it("sem x-request-id, a parte sai do manifesto", () => {
    const v1 = sign(`id:123456;ts:${ts};`);
    expect(verifyMpSignature({ ...base, xRequestId: null, xSignature: `ts=${ts},v1=${v1}` })).toBe(true);
  });
});
