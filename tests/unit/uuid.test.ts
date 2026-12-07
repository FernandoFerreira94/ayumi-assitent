import { describe, expect, it } from "vitest";
import { isUuid } from "@/lib/uuid";

describe("isUuid", () => {
  it("aceita uuid, rejeita 36 hifens, tamanho errado e não-texto", () => {
    expect(isUuid("0b2f4c1e-9a3d-4e5f-8a6b-1c2d3e4f5a6b")).toBe(true);
    expect(isUuid("0B2F4C1E-9A3D-4E5F-8A6B-1C2D3E4F5A6B")).toBe(true);
    expect(isUuid("-".repeat(36))).toBe(false);
    expect(isUuid("a".repeat(36))).toBe(false);
    expect(isUuid("0b2f4c1e-9a3d-4e5f-8a6b-1c2d3e4f5a6")).toBe(false);
    expect(isUuid(undefined)).toBe(false);
    expect(isUuid(["0b2f4c1e-9a3d-4e5f-8a6b-1c2d3e4f5a6b"])).toBe(false);
  });
});
