import { describe, expect, it } from "vitest";
import { fitSize } from "@/features/messaging/photo";
import { COMMON_EMOJIS } from "@/features/messaging/emoji";

describe("tamanho da foto do chat", () => {
  it("reduz o maior lado mantendo a proporção", () => {
    expect(fitSize(4000, 3000)).toEqual({ w: 1280, h: 960 });
    expect(fitSize(3000, 4000)).toEqual({ w: 960, h: 1280 });
  });
  it("nunca amplia foto pequena", () => {
    expect(fitSize(800, 600)).toEqual({ w: 800, h: 600 });
  });
  it("grade de emojis sem repetidos", () => {
    expect(new Set(COMMON_EMOJIS).size).toBe(COMMON_EMOJIS.length);
  });
});
