import { describe, expect, it } from "vitest";
import { validatePayout } from "@/features/team/payout";

describe("validatePayout", () => {
  it("pix exige a chave (1 a 140 caracteres) e apara espaços", () => {
    expect(validatePayout({ method: "pix", details: "  ana@x.com " })).toEqual({
      ok: true,
      data: { method: "pix", details: "ana@x.com" },
    });
    expect(validatePayout({ method: "pix", details: "   " })).toMatchObject({ ok: false, code: "VALIDATION", field: "details" });
    expect(validatePayout({ method: "pix", details: null })).toMatchObject({ ok: false, field: "details" });
    expect(validatePayout({ method: "pix", details: "x".repeat(140) }).ok).toBe(true);
    expect(validatePayout({ method: "pix", details: "x".repeat(141) })).toMatchObject({ ok: false, field: "details" });
  });

  it("transferência e outro exigem o detalhe", () => {
    expect(validatePayout({ method: "transfer", details: "Banco 1, ag 2, cc 3" }).ok).toBe(true);
    expect(validatePayout({ method: "transfer", details: "" })).toMatchObject({ ok: false, field: "details" });
    expect(validatePayout({ method: "other", details: "Vale-presente" }).ok).toBe(true);
    expect(validatePayout({ method: "other", details: null })).toMatchObject({ ok: false, field: "details" });
  });

  it("dinheiro ignora o detalhe e grava null", () => {
    expect(validatePayout({ method: "cash", details: "lixo" })).toEqual({
      ok: true,
      data: { method: "cash", details: null },
    });
  });

  it("detalhe com 201 caracteres é VALIDATION no campo details", () => {
    for (const method of ["pix", "transfer", "other"] as const)
      expect(validatePayout({ method, details: "x".repeat(201) })).toMatchObject({
        ok: false,
        code: "VALIDATION",
        field: "details",
      });
    expect(validatePayout({ method: "transfer", details: "x".repeat(200) }).ok).toBe(true);
  });

  it("forma desconhecida é VALIDATION em method", () => {
    expect(validatePayout({ method: "cheque" as never, details: "x" })).toMatchObject({ ok: false, field: "method" });
  });
});
