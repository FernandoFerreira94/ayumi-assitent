import { describe, expect, it } from "vitest";
import { looseRequestTitle } from "@/features/loose-requests/text";

describe("looseRequestTitle", () => {
  it("usa o primeiro nome e o pedido", () => {
    expect(looseRequestTitle("Bia Souza", "reschedule")).toBe("Bia quer remarcar");
    expect(looseRequestTitle("Bia Souza", "cancel")).toBe("Bia quer cancelar");
  });
});
