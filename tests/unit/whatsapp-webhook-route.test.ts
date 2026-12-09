// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const handleInbound = vi.fn();
const applyDeliveries = vi.fn();
const tenantIdByInstance = vi.fn();
vi.mock("@/features/messaging/inbound", () => ({ handleInbound: (...a: unknown[]) => handleInbound(...a) }));
vi.mock("@/features/messaging/delivery", async (orig) => ({
  ...(await orig<typeof import("@/features/messaging/delivery")>()),
  applyDeliveries: (...a: unknown[]) => applyDeliveries(...a),
}));
vi.mock("@/features/messaging/provider", () => ({
  tenantIdByInstance: (i: string) => tenantIdByInstance(i),
  loadWaTenant: vi.fn(),
  messagingForTenant: vi.fn(),
}));
vi.mock("@/features/messaging/webhook-url", () => ({ isValidWebhookToken: (t: string | null) => t === "good" }));
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => null }));
vi.mock("@/features/deposit-proofs/media", () => ({ fetchMedia: vi.fn() }));
vi.mock("@/features/deposit-proofs/read", () => ({ readProof: vi.fn() }));
vi.mock("@/features/messaging/classify", () => ({ classifyReply: vi.fn(), extractDatePref: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));

const { POST } = await import("@/app/api/whatsapp/webhook/route");

const upsert = (instance: string) => ({
  event: "messages.upsert",
  instance,
  data: {
    key: { id: "M1", fromMe: false, remoteJid: "5511988887777@s.whatsapp.net" },
    message: { conversation: "1" },
  },
});
const update = (instance: string) => ({
  event: "messages.update",
  instance,
  data: { keyId: "M2", fromMe: true, status: "READ" },
});
const call = (body: unknown, token = "good") =>
  POST(new Request(`https://app.test/api/whatsapp/webhook?token=${token}`, { method: "POST", body: JSON.stringify(body) }));

describe("POST /api/whatsapp/webhook (Evolution)", () => {
  beforeEach(() => {
    handleInbound.mockReset().mockResolvedValue({ handled: true });
    applyDeliveries.mockReset().mockResolvedValue(1);
    tenantIdByInstance.mockReset().mockImplementation(async (i: string) => (i === "studio-x" ? "T1" : null));
  });

  it("instância sem salão: 200 ignorado, nada é tratado", async () => {
    for (const body of [upsert("studio-fantasma"), update("studio-fantasma")]) {
      const res = await call(body);
      expect(res.status).toBe(200);
      expect(await res.json()).toEqual({ ok: true, ignored: true });
    }
    expect(handleInbound).not.toHaveBeenCalled();
    expect(applyDeliveries).not.toHaveBeenCalled();
  });

  it("mensagem nova chega ao tratamento com o tenantId já resolvido", async () => {
    const res = await call(upsert("studio-x"));
    expect(await res.json()).toEqual({ ok: true, handled: true });
    expect(handleInbound.mock.calls[0][0]).toMatchObject({ tenantId: "T1", externalId: "M1", text: "1" });
  });

  it("aviso de entrega usa o tenantId resolvido", async () => {
    await call(update("studio-x"));
    expect(applyDeliveries.mock.calls[0][0]).toEqual([{ tenantId: "T1", externalId: "M2", delivery: "read" }]);
  });

  it("token errado: 401", async () => {
    expect((await call(upsert("studio-x"), "bad")).status).toBe(401);
  });
});
