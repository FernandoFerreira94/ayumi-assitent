// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WaTenant } from "@/features/messaging/provider";

const load = vi.fn();
vi.mock("@/db/client", () => ({ getDb: () => ({}) }));
vi.mock("@/features/messaging/provider", async (orig) => ({
  ...(await orig<typeof import("@/features/messaging/provider")>()),
  loadWaTenant: (...a: unknown[]) => load(...a),
}));

const { fetchMedia } = await import("@/features/deposit-proofs/media");
const { disconnectTenantWa } = await import("@/features/messaging/provider");

const evo = (instance: string | null): WaTenant => ({ id: "t1", provider: "evolution", instance, meta: null, gupshup: null });
const meta: WaTenant = { id: "t2", provider: "meta", instance: null, gupshup: null, meta: { phoneNumberId: "1", wabaId: null, accessToken: "x", disconnectedAt: null } };

describe("fetchMedia(tenantId, id)", () => {
  beforeEach(() => {
    load.mockReset();
    vi.stubGlobal("fetch", vi.fn());
  });

  it("salão Meta: null, sem chamar a Evolution", async () => {
    load.mockResolvedValue(meta);
    expect(await fetchMedia("t2", "m1")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("salão sem instância: null", async () => {
    load.mockResolvedValue(evo(null));
    expect(await fetchMedia("t1", "m1")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
  it("salão inexistente: null", async () => {
    load.mockResolvedValue(null);
    expect(await fetchMedia("x", "m1")).toBeNull();
  });
});

describe("disconnectTenantWa", () => {
  const env = process.env;
  beforeEach(() => {
    process.env = { ...env, EVOLUTION_URL: "http://evo.local", EVOLUTION_API_KEY: "k" };
  });

  it("logout com erro ignorado e depois remove a instância", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: { method?: string }) => {
        calls.push(`${init?.method} ${url}`);
        return new Response("{}", { status: url.includes("/logout/") ? 500 : 200 });
      }),
    );
    try {
      await expect(disconnectTenantWa(evo("salao-1"))).resolves.toBeUndefined();
    } finally {
      vi.unstubAllGlobals();
      process.env = env;
    }
    expect(calls).toEqual([
      "DELETE http://evo.local/instance/logout/salao-1",
      "DELETE http://evo.local/instance/delete/salao-1",
    ]);
  });
});
