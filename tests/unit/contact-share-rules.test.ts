import { describe, expect, it } from "vitest";
import { canRequest } from "@/features/contacts/share-rules";

describe("canRequest", () => {
  const now = new Date("2026-12-13T12:00:00Z");
  const ago = (days: number) => new Date(now.getTime() - days * 86_400_000);
  it("libera o primeiro pedido e só repete depois de 7 dias", () => {
    expect(canRequest(null, now)).toBe(true);
    expect(canRequest(ago(6), now)).toBe(false);
    expect(canRequest(ago(7), now)).toBe(true);
  });
});
