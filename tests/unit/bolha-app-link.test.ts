import { describe, expect, it } from "vitest";
import { appLinkText, sendAppLink } from "@/features/bolha/app-link";
import { isInAppBrowser } from "@/features/install/platform";
import { prevStep, type EntryFacts } from "@/features/onboarding/steps";

const facts: EntryFacts = {
  push: "ask",
  googleConnected: false,
  locationOn: false,
  profileComplete: false,
  messages: {} as EntryFacts["messages"],
  messageAddress: "",
  whatsappOn: false,
} as EntryFacts;

describe("link do app por WhatsApp", () => {
  it("fica desligado sem a flag ou sem o número", async () => {
    expect(await sendAppLink("+5511999999999", "Ana", {} as NodeJS.ProcessEnv)).toBe(false);
    expect(await sendAppLink("+5511999999999", "Ana", { BOLHA_APP_LINK_ENABLED: "true" } as unknown as NodeJS.ProcessEnv)).toBe(false);
  });
  it("texto traz o link e o nome", () => {
    expect(appLinkText("Ana")).toContain("Oi, Ana!");
    expect(appLinkText("")).toContain("https://app.bubbly.app.br");
  });
});

describe("instalação e voltar", () => {
  it("reconhece o navegador do Instagram", () => {
    expect(isInAppBrowser("Mozilla/5.0 (iPhone) AppleWebKit Mobile/15E148 Instagram 300.0")).toBe(true);
    expect(isInAppBrowser("Mozilla/5.0 (iPhone) Version/17 Mobile/15E148 Safari/604.1")).toBe(false);
  });
  it("voltar pula telas resolvidas e acaba na primeira", () => {
    expect(prevStep("salon", facts)).toBe("you");
    expect(prevStep("you", facts)).toBeNull();
    expect(prevStep("calendar", { ...facts, push: "on" })).toBe("messages");
    expect(prevStep("done", { ...facts, installHow: "safari-ios" })).toBe("install");
  });
});
