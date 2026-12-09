// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const handleInbound = vi.fn();
const applyDeliveries = vi.fn();
const tenantIdByPhoneNumberId = vi.fn();
vi.mock("@/features/messaging/inbound", () => ({ handleInbound: (...a: unknown[]) => handleInbound(...a) }));
vi.mock("@/features/messaging/delivery", () => ({ applyDeliveries: (...a: unknown[]) => applyDeliveries(...a) }));
vi.mock("@/features/messaging/provider", () => ({
  tenantIdByPhoneNumberId: (p: string) => tenantIdByPhoneNumberId(p),
  loadWaTenant: vi.fn(),
  messagingForTenant: vi.fn(),
}));
vi.mock("@/features/push/webpush", () => ({ pushFromEnv: () => null }));
vi.mock("@/features/deposit-proofs/media", () => ({ fetchMedia: vi.fn() }));
vi.mock("@/features/deposit-proofs/read", () => ({ readProof: vi.fn() }));
vi.mock("@/features/messaging/classify", () => ({ classifyReply: vi.fn(), extractDatePref: vi.fn() }));
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));

const { GET, POST } = await import("@/app/api/whatsapp/meta/webhook/route");

const SECRET = "app-secret-falso";
const TOKEN = "verify-token-falso";
const sign = (raw: string, secret = SECRET) => "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
const payload = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    entry: [{ changes: [{ field: "messages", value: { metadata: { phone_number_id: "PN1" }, ...extra } }] }],
  });
const textMsg = payload({ messages: [{ from: "5511988887777", id: "wamid.1", type: "text", text: { body: "1" } }] });
const statusMsg = payload({ statuses: [{ id: "wamid.2", status: "read" }] });
const post = (raw: string, sig: string | null) =>
  POST(new Request("https://app.test/api/whatsapp/meta/webhook", { method: "POST", body: raw, headers: sig ? { "x-hub-signature-256": sig } : {} }));
const get = (q: string) => GET(new Request(`https://app.test/api/whatsapp/meta/webhook?${q}`));

describe("/api/whatsapp/meta/webhook", () => {
  beforeEach(() => {
    vi.stubEnv("META_APP_SECRET", SECRET);
    vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", TOKEN);
    vi.stubEnv("WHATSAPP_META_ENABLED", "1");
    handleInbound.mockReset().mockResolvedValue({ handled: true });
    applyDeliveries.mockReset().mockResolvedValue(1);
    tenantIdByPhoneNumberId.mockReset().mockImplementation(async (p: string) => (p === "PN1" ? "T1" : null));
  });
  afterEach(() => vi.unstubAllEnvs());

  describe("GET (verificação)", () => {
    it("token certo: 200 com o challenge", async () => {
      const res = await get(`hub.mode=subscribe&hub.verify_token=${TOKEN}&hub.challenge=12345`);
      expect(res.status).toBe(200);
      expect(await res.text()).toBe("12345");
    });
    it("token errado, modo errado ou sem token: 403", async () => {
      expect((await get("hub.mode=subscribe&hub.verify_token=outro&hub.challenge=1")).status).toBe(403);
      expect((await get(`hub.mode=unsubscribe&hub.verify_token=${TOKEN}&hub.challenge=1`)).status).toBe(403);
      expect((await get("hub.mode=subscribe&hub.challenge=1")).status).toBe(403);
    });
    it("sem META_WEBHOOK_VERIFY_TOKEN configurado: 403 mesmo com token vazio", async () => {
      vi.stubEnv("META_WEBHOOK_VERIFY_TOKEN", "");
      expect((await get("hub.mode=subscribe&hub.verify_token=&hub.challenge=1")).status).toBe(403);
    });
    it("funciona com a flag desligada", async () => {
      vi.stubEnv("WHATSAPP_META_ENABLED", "");
      expect((await get(`hub.mode=subscribe&hub.verify_token=${TOKEN}&hub.challenge=7`)).status).toBe(200);
    });
  });

  describe("POST", () => {
    it("assinatura inválida, ausente ou de corpo alterado: 401 sem JSON.parse nem banco (Review Focus 3)", async () => {
      const parse = vi.spyOn(JSON, "parse");
      for (const [raw, sig] of [
        [textMsg, sign(textMsg, "outro")],
        [textMsg, null],
        [textMsg + " ", sign(textMsg)],
      ] as const) {
        expect((await post(raw, sig)).status).toBe(401);
      }
      expect(parse).not.toHaveBeenCalled();
      parse.mockRestore();
      expect(tenantIdByPhoneNumberId).not.toHaveBeenCalled();
      expect(handleInbound).not.toHaveBeenCalled();
      expect(applyDeliveries).not.toHaveBeenCalled();
    });

    it("sem META_APP_SECRET: 503 sem processar", async () => {
      vi.stubEnv("META_APP_SECRET", "");
      expect((await post(textMsg, sign(textMsg, ""))).status).toBe(503);
      expect(tenantIdByPhoneNumberId).not.toHaveBeenCalled();
      expect(handleInbound).not.toHaveBeenCalled();
    });

    it("flag desligada: 200 sem processar nada", async () => {
      vi.stubEnv("WHATSAPP_META_ENABLED", "0");
      const res = await post(textMsg, sign(textMsg));
      expect(res.status).toBe(200);
      expect(tenantIdByPhoneNumberId).not.toHaveBeenCalled();
      expect(handleInbound).not.toHaveBeenCalled();
      expect(applyDeliveries).not.toHaveBeenCalled();
    });

    it("mensagem assinada chega ao tratamento com o tenantId resolvido", async () => {
      const res = await post(textMsg, sign(textMsg));
      expect(res.status).toBe(200);
      expect(handleInbound.mock.calls[0][0]).toMatchObject({ tenantId: "T1", externalId: "wamid.1", phoneDigits: "5511988887777", text: "1" });
    });

    it("status chega a applyDeliveries", async () => {
      const res = await post(statusMsg, sign(statusMsg));
      expect(res.status).toBe(200);
      expect(applyDeliveries.mock.calls[0][0]).toEqual([{ tenantId: "T1", externalId: "wamid.2", delivery: "read" }]);
    });

    it("phone_number_id desconhecido: 200 ignorado (Review Focus 4)", async () => {
      const raw = payload({ messages: [{ from: "5511988887777", id: "w", type: "text", text: { body: "1" } }] }).replace("PN1", "PN-FANTASMA");
      const res = await post(raw, sign(raw));
      expect(res.status).toBe(200);
      expect(handleInbound).not.toHaveBeenCalled();
      expect(applyDeliveries).not.toHaveBeenCalled();
    });

    it("JSON inválido mas assinado: 200 ignorado", async () => {
      expect((await post("{nao-json", sign("{nao-json"))).status).toBe(200);
    });

    it("falha real no tratamento: 500, sem vazar o corpo no log", async () => {
      handleInbound.mockRejectedValue(new Error("db caiu"));
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      const res = await post(textMsg, sign(textMsg));
      expect(res.status).toBe(500);
      const logged = JSON.stringify(log.mock.calls);
      expect(logged).not.toContain("5511988887777");
      expect(logged).not.toContain(SECRET);
      log.mockRestore();
    });

    it("falha em applyDeliveries: 500", async () => {
      applyDeliveries.mockRejectedValue(new Error("x"));
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      expect((await post(statusMsg, sign(statusMsg))).status).toBe(500);
      log.mockRestore();
    });
  });
});

describe("POST: assinatura sobre os bytes brutos", () => {
  it("corpo com UTF-8 válido e acentos continua passando", async () => {
    vi.stubEnv("META_APP_SECRET", SECRET);
    vi.stubEnv("WHATSAPP_META_ENABLED", "1");
    tenantIdByPhoneNumberId.mockReset().mockResolvedValue("T1");
    handleInbound.mockReset().mockResolvedValue({ handled: true });
    const raw = payload({ messages: [{ from: "5511988887777", id: "w", type: "text", text: { body: "não vou, ação" } }] });
    expect((await post(raw, sign(raw))).status).toBe(200);
    expect(handleInbound.mock.calls[0][0].text).toBe("não vou, ação");
    vi.unstubAllEnvs();
  });
  it("bytes inválidos assinados sobre os bytes originais passam na assinatura (JSON ruim: 200 ignorado)", async () => {
    vi.stubEnv("META_APP_SECRET", SECRET);
    vi.stubEnv("WHATSAPP_META_ENABLED", "1");
    const bytes = Buffer.from([0x7b, 0xff, 0x7d]);
    const sig = "sha256=" + createHmac("sha256", SECRET).update(bytes).digest("hex");
    const res = await POST(new Request("https://app.test/api/whatsapp/meta/webhook", { method: "POST", body: bytes, headers: { "x-hub-signature-256": sig } }));
    expect(res.status).toBe(200);
    vi.unstubAllEnvs();
  });
});
