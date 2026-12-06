import { describe, expect, it } from "vitest";
import { canConclude } from "@/features/appointments/no-show";

describe("canConclude", () => {
  const start = new Date("2030-04-10T13:00:00Z");
  it("não conclui antes do início", () => {
    expect(canConclude(start, new Date("2030-04-10T12:59:59Z"))).toBe(false);
  });
  it("conclui a partir do início", () => {
    expect(canConclude(start, start)).toBe(true);
    expect(canConclude(start, new Date("2030-04-10T15:00:00Z"))).toBe(true);
  });
});
