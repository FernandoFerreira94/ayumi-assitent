import { describe, expect, it } from "vitest";
import { WINDOW_MS, isWindowOpen } from "@/features/messaging/window";

const now = new Date("2026-12-09T12:00:00Z");

describe("isWindowOpen (janela de 24h do WhatsApp oficial)", () => {
  it("sem mensagem recebida a janela está fechada", () => {
    expect(isWindowOpen(null, now)).toBe(false);
  });
  it("23h59 depois da última recebida ainda está aberta", () => {
    expect(isWindowOpen(new Date(now.getTime() - (WINDOW_MS - 60_000)), now)).toBe(true);
  });
  it("exatamente 24h fecha", () => {
    expect(isWindowOpen(new Date(now.getTime() - WINDOW_MS), now)).toBe(false);
  });
});
