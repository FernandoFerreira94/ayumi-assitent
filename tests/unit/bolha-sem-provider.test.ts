import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// O Bolha fala sempre pela Evolution do produto, nunca pelo provedor escolhido por salão.
describe("rota do Bolha", () => {
  const src = readFileSync("src/app/api/whatsapp/bolha/route.ts", "utf8");
  it("envia pelo porto do suporte, que usa messagingForInstance", () => {
    expect(src).toMatch(/supportMessaging/);
    expect(readFileSync("src/features/support/messaging.ts", "utf8")).toMatch(/messagingForInstance/);
  });
  it("não importa o provedor por salão", () => expect(src).not.toMatch(/messaging\/provider|\.\/provider/));
});
