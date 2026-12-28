import { describe, expect, it } from "vitest";
import { agentPatchSchema } from "@/features/agenda-ia/config-rules";
import { contextBlock, type AgentContext } from "@/features/agenda-ia/prompt";
import { EMOJIS, preview, TONES } from "@/features/agenda-ia/voice";

const base: AgentContext = {
  salon: { name: "Studio", address: null, hours: [], rules: "" },
  services: [],
  upcoming: [],
  client: { firstName: null, known: false },
  levels: { book: "auto", reschedule: "auto", cancel: "ask" },
  windowDays: 30,
  waitlistOn: false,
  pending: null,
};
const NOW = new Date("2030-05-13T10:00:00-03:00");

describe("jeito de falar da Bubbly", () => {
  it("vai para o pedido ao modelo; sem escolha, acolhedora com poucos emojis", () => {
    expect(contextBlock(base, NOW)).toContain("Jeito de falar: acolhedor");
    expect(contextBlock(base, NOW)).toContain("No máximo 1 emoji");
    const formal = contextBlock({ ...base, voice: { tone: "formal", emoji: "nenhum" } }, NOW);
    expect(formal).toContain("senhor");
    expect(formal).toContain("Sem emojis");
  });
  it("o exemplo muda com o tom e com os emojis", () => {
    const all = TONES.flatMap((tone) => EMOJIS.map((emoji) => preview({ tone, emoji })));
    expect(new Set(all).size).toBe(TONES.length * EMOJIS.length);
    expect(preview({ tone: "direta", emoji: "nenhum" })).not.toMatch(/\p{Extended_Pictographic}/u);
  });
  it("a tela grava só valores da lista", () => {
    expect(agentPatchSchema.safeParse({ tone: "delicada", emoji: "bastante", rulesOn: false }).success).toBe(true);
    expect(agentPatchSchema.safeParse({ tone: "brava" }).success).toBe(false);
    expect(agentPatchSchema.safeParse({ emoji: "muitos" }).success).toBe(false);
  });
});
