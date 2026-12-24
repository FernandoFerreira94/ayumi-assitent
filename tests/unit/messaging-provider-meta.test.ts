// @vitest-environment node
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MessagingTransientError } from "@/features/messaging/port";
import type { WaTenant } from "@/features/messaging/provider";

const withTenant = vi.fn();
vi.mock("@/db/client", () => ({ getDb: () => ({}), withTenant: (...a: unknown[]) => withTenant(...a) }));

const reserveUsage = vi.hoisted(() => vi.fn());
vi.mock("@/features/messaging/usage", () => ({ reserveUsage, settleUsage: vi.fn() }));

const { messagingForTenant, adminForTenant } = await import("@/features/messaging/provider");
const { writeToken } = await import("@/features/google/token-crypto");

const FAKE = "EAAFAKE-token-de-teste";
const envOn = { WHATSAPP_META_ENABLED: "1", META_GRAPH_VERSION: "v99.0" } as unknown as NodeJS.ProcessEnv;
let tenant: WaTenant;

beforeAll(async () => {
  process.env.BETTER_AUTH_SECRET = "segredo-de-teste-para-cifrar-0123456789";
  tenant = {
    id: "t-meta",
    provider: "meta",
    instance: null,
    gupshup: null,
    meta: { phoneNumberId: "pn-1", wabaId: "waba-1", accessToken: await writeToken(FAKE), disconnectedAt: null },
  };
});
afterEach(() => {
  withTenant.mockReset();
  vi.unstubAllGlobals();
});

describe("messagingForTenant (Meta)", () => {
  it("flag desligada: null", async () => {
    expect(await messagingForTenant(tenant, { META_GRAPH_VERSION: "v99.0" } as unknown as NodeJS.ProcessEnv)).toBeNull();
    expect(await messagingForTenant(tenant, { ...envOn, WHATSAPP_META_ENABLED: "0" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
  it("sem META_GRAPH_VERSION: null", async () => {
    expect(await messagingForTenant(tenant, { WHATSAPP_META_ENABLED: "1" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
  it("sem conta Meta: null", async () => {
    expect(await messagingForTenant({ ...tenant, meta: null }, envOn)).toBeNull();
  });
  it("flag ligada com conta: devolve a porta", async () => {
    expect(await messagingForTenant(tenant, envOn)).not.toBeNull();
  });
  it("consulta da janela que falha vira MessagingTransientError (volta para a fila)", async () => {
    withTenant.mockRejectedValue(new Error("connection terminated"));
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const port = (await messagingForTenant(tenant, envOn))!;
    await expect(port.sendText("+5511999990001", "oi")).rejects.toBeInstanceOf(MessagingTransientError);
    await expect(port.sendText("+5511999990001", "oi")).rejects.toMatchObject({ message: "window_lookup", notSent: true });
    await expect(
      port.sendNotice("+5511999990001", { kind: "lembrete", text: "t", vars: {} } as never),
    ).rejects.toBeInstanceOf(MessagingTransientError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("consulta do modelo que falha também volta para a fila", async () => {
    // 1ª consulta: janela fechada; 2ª (estado do modelo): banco caiu
    withTenant.mockResolvedValueOnce(new Date(Date.now() - 30 * 3_600_000)).mockRejectedValue(new Error("connection terminated"));
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const port = (await messagingForTenant(tenant, envOn))!;
    await expect(port.sendNotice("+5511999990001", { kind: "aniversario", text: "t", vars: { nome: "Ana" } })).rejects.toMatchObject({
      message: "template_lookup",
      notSent: true,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });
  it("janela aberta (recebida há 1h) manda texto livre com o token decifrado", async () => {
    withTenant.mockResolvedValue(new Date(Date.now() - 3_600_000));
    const seen: { url: string; auth: string | null; body: string }[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init: RequestInit) => {
        seen.push({ url, auth: new Headers(init.headers).get("authorization"), body: String(init.body) });
        return new Response(JSON.stringify({ messages: [{ id: "wamid.1" }] }), { status: 200 });
      }),
    );
    const port = (await messagingForTenant(tenant, envOn))!;
    expect(await port.sendText("+5511999990001", "oi")).toEqual({ id: "wamid.1" });
    // O número da Meta é pago pelo próprio salão: não passa pelo saldo
    expect(reserveUsage).not.toHaveBeenCalled();
    expect(seen[0].url).toBe("https://graph.facebook.com/v99.0/pn-1/messages");
    expect(seen[0].auth).toBe(`Bearer ${FAKE}`);
    expect(JSON.parse(seen[0].body).type).toBe("text");
  });
});

describe("adminForTenant (Meta)", () => {
  it("sem META_GRAPH_VERSION: null", () => {
    expect(adminForTenant(tenant, {} as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
  it("meta sem conta: null", () => {
    expect(adminForTenant({ ...tenant, meta: null }, envOn)).toBeNull();
  });
  it("funciona mesmo com a flag desligada (dá para desconectar); state usa o token decifrado", async () => {
    const auth: (string | null)[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (_u: string, init: RequestInit) => {
        auth.push(new Headers(init.headers).get("authorization"));
        return new Response(JSON.stringify({ status: "CONNECTED" }), { status: 200 });
      }),
    );
    const admin = adminForTenant(tenant, { META_GRAPH_VERSION: "v99.0" } as unknown as NodeJS.ProcessEnv)!;
    expect(admin).not.toBeNull();
    expect(await admin.state()).toBe("open");
    expect(auth).toEqual([`Bearer ${FAKE}`]);
  });
});
