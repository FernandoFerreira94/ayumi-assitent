import { describe, expect, it } from "vitest";
import { isInAppBrowser } from "@/features/install/platform";
import { prevStep, type EntryFacts } from "@/features/onboarding/steps";

const facts: EntryFacts = { push: "ask", googleConnected: false, locationOn: false, profileComplete: false, isProfessional: false, soloSalon: true };

describe("instalação e voltar", () => {
  it("reconhece o navegador do Instagram", () => {
    expect(isInAppBrowser("Mozilla/5.0 (iPhone) AppleWebKit Mobile/15E148 Instagram 300.0")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone) Version/17 Mobile/15E148 Safari/604.1")).toBe(false);
  });
  it("voltar pula telas resolvidas e acaba na primeira", () => {
    expect(prevStep("salon", facts)).toBe("you");
    expect(prevStep("you", facts)).toBe("assistant");
    expect(prevStep("assistant", facts)).toBeNull();
    expect(prevStep("calendar", { ...facts, push: "on" })).toBe("messages");
    expect(prevStep("done", { ...facts, installHow: "safari-ios" })).toBe("install");
  });
});
