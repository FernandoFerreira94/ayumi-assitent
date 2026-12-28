import { describe, expect, it } from "vitest";
import { matchesPicker } from "@/lib/match-picker";

const ana = { label: "Ana Júlia", hint: "(12) 99739-2658" };

describe("matchesPicker", () => {
  it.each(["", "ana", "julia", "99739", "2658", "12 99739-2658", "(12) 99739", "+55 12 99739-2658", "5512997392658"])(
    "acha por %j",
    (q) => expect(matchesPicker(ana, q)).toBe(true),
  );
  it.each(["bia", "1111", "ana 99739"])("não acha por %j", (q) => expect(matchesPicker(ana, q)).toBe(false));
  it("número não casa com preço nem com Instagram", () => {
    expect(matchesPicker({ label: "Corte", hint: "R$ 45,00" }, "4500")).toBe(false);
    expect(matchesPicker({ label: "Bia", hint: "@bia2658 · sem WhatsApp" }, "2658")).toBe(false);
  });
});
