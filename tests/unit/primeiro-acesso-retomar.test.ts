// @vitest-environment node
import { describe, expect, it } from "vitest";
import { hiddenDots, resumeStep, type EntryFacts } from "@/features/onboarding/steps";

const facts: EntryFacts = { push: "none", googleConnected: false, locationOn: false, profileComplete: true, isProfessional: false, soloSalon: true };

describe("primeiro acesso: retomar e contador", () => {
  it("continua de onde parou", () => expect(resumeStep("messages", "assistant", facts)).toBe("messages"));
  it("sem nada salvo, lixo ou passo anterior: começa do início", () => {
    for (const s of [null, "xyz", "assistant"]) expect(resumeStep(s, "assistant", facts)).toBe("assistant");
  });
  it("perfil incompleto não pula os dados; a volta do Google manda", () => {
    expect(resumeStep("hours", "assistant", { ...facts, profileComplete: false })).toBe("assistant");
    expect(resumeStep("intro", "calendar", facts)).toBe("calendar");
  });
  it("aparelho sem aviso tira o trecho da conta", () => {
    expect(hiddenDots("none")).toEqual(["push"]);
    expect(hiddenDots("ask")).toEqual([]);
  });
});
