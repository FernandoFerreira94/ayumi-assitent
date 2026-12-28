// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SUPPORT_INSTANCE } from "@/features/support/wa-instance";

const handleBolha = vi.fn();
vi.mock("@/features/bolha/handle", () => ({ handleBolha: (...a: unknown[]) => handleBolha(...a) }));
vi.mock("@/features/bolha/store", () => ({ dbBolhaStore: () => ({}) }));
vi.mock("@/features/comandos-dono/deps", () => ({ dbOwnerDeps: () => ({}) }));
vi.mock("@/features/bolha/reply", () => ({ anthropicBolha: () => vi.fn() }));
vi.mock("@/features/admin/alerts", () => ({ notifyAdmins: vi.fn() }));
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => null }));
vi.mock("@/features/support/messaging", () => ({ supportMessaging: () => ({ sendText: vi.fn() }) }));
vi.mock("@/features/messaging/webhook-url", () => ({
  isValidWebhookToken: (t: string | null) => t === "good",
}));

const { POST } = await import("@/app/api/whatsapp/bolha/route");

const upsert = (instance: string) => ({
  event: "messages.upsert",
  instance,
  data: {
    key: { id: "M1", fromMe: false, remoteJid: "5511988887777@s.whatsapp.net" },
    message: { conversation: "oi" },
  },
});
const call = (body: unknown, token = "good") =>
  POST(
    new Request(`https://app.test/api/whatsapp/bolha?token=${token}`, { method: "POST", body: JSON.stringify(body) }),
  );

describe("POST /api/whatsapp/bolha", () => {
  beforeEach(() => {
    handleBolha.mockReset().mockResolvedValue({ handled: true, reason: "ai" });
  });

  it("instância de salão é recusada", async () => {
    expect((await call(upsert("salao-x"))).status).toBe(401);
    expect(handleBolha).not.toHaveBeenCalled();
  });

  it("token errado é recusado", async () => {
    expect((await call(upsert(SUPPORT_INSTANCE), "bad")).status).toBe(401);
  });

  it("evento que não é mensagem é ignorado com 200", async () => {
    const r = await call({ event: "connection.update", instance: SUPPORT_INSTANCE });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true, ignored: true });
  });

  it("mensagem válida vai para o bot", async () => {
    const r = await call(upsert(SUPPORT_INSTANCE));
    expect(await r.json()).toEqual({ ok: true, handled: true });
    expect(handleBolha.mock.calls[0][0]).toMatchObject({ phoneDigits: "5511988887777", text: "oi" });
  });

  it("falha no bot devolve 500 para a Evolution reenviar", async () => {
    handleBolha.mockRejectedValue(new Error("x"));
    expect((await call(upsert(SUPPORT_INSTANCE))).status).toBe(500);
  });
});
