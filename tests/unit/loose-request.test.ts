import { describe, expect, it } from "vitest";
import { looseRequestIntent } from "@/features/messaging/loose-request";

describe("looseRequestIntent", () => {
  it.each([
    ["preciso remarcar", "reschedule"],
    ["não vou conseguir ir", "cancel"],
    ["quero cancelar", "cancel"],
    ["vou sim", null],
    ["posso cancelar?", null],
    ["2", null],
    ["obrigada!", null],
    ["a".repeat(201), null],
  ])("%s", (text, expected) => {
    expect(looseRequestIntent(text, false)).toBe(expected);
  });

  it("mídia nunca vale", () => {
    expect(looseRequestIntent("preciso remarcar", true)).toBeNull();
  });
});
