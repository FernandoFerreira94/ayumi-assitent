import { describe, expect, it } from "vitest";
import { parseVerdict } from "@/features/messaging/classify";

describe("parseVerdict: preferência de data", () => {
  it("lê preference true", () => {
    expect(parseVerdict('{"intent":"reschedule","confidence":0.93,"preference":true}')).toEqual({
      intent: "reschedule",
      confidence: 0.93,
      preference: true,
    });
  });
  it("preference ausente vira false", () => {
    expect(parseVerdict('{"intent":"confirm","confidence":0.99}')).toEqual({
      intent: "confirm",
      confidence: 0.99,
      preference: false,
    });
  });
  it("preference não booleano vira false", () => {
    expect(parseVerdict('{"intent":"reschedule","confidence":0.9,"preference":"sim"}')).toEqual({
      intent: "reschedule",
      confidence: 0.9,
      preference: false,
    });
  });
});
