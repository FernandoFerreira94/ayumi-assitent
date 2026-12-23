import { describe, expect, it, vi } from "vitest";
import { adminForTenant, isWhatsAppConnected, messagingForTenant, type WaTenant } from "@/features/messaging/provider";

const evo = (instance: string | null): WaTenant => ({ id: "t1", provider: "evolution", instance, meta: null });
const meta = (withAccount: boolean): WaTenant => ({
  id: "t2",
  provider: "meta",
  instance: null,
  meta: withAccount ? { phoneNumberId: "123", wabaId: null, accessToken: "cifrado", disconnectedAt: null } : null,
});
const evoEnv = { EVOLUTION_URL: "http://evo.local", EVOLUTION_API_KEY: "k" } as unknown as NodeJS.ProcessEnv;

describe("isWhatsAppConnected", () => {
  it("evolution com instância está conectado", () => expect(isWhatsAppConnected(evo("salao-1"))).toBe(true));
  it("evolution sem instância não está conectado", () => expect(isWhatsAppConnected(evo(null))).toBe(false));
  it("meta com conta está conectado", () => expect(isWhatsAppConnected(meta(true))).toBe(true));
  it("meta sem conta não está conectado", () => expect(isWhatsAppConnected(meta(false))).toBe(false));
});

describe("messagingForTenant", () => {
  it("evolution com env devolve porta", async () => {
    expect(await messagingForTenant(evo("salao-1"), evoEnv)).not.toBeNull();
  });
  it("evolution sem env devolve null", async () => {
    expect(await messagingForTenant(evo("salao-1"), {} as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
  it("evolution sem instância devolve null", async () => {
    expect(await messagingForTenant(evo(null), evoEnv)).toBeNull();
  });
  it("meta com a flag desligada no ambiente devolve null", async () => {
    expect(await messagingForTenant(meta(true), evoEnv)).toBeNull();
  });
});

describe("salão gupshup (ainda sem adaptador)", () => {
  // Carrega a instância antiga e a Evolution está configurada: mesmo assim nada pode sair por ela
  const gupshup: WaTenant = { id: "t3", provider: "gupshup", instance: "velha", meta: null };

  it("não tem porta, administração nem conta como conectado", async () => {
    expect(await messagingForTenant(gupshup, evoEnv)).toBeNull();
    expect(isWhatsAppConnected(gupshup)).toBe(false);
    expect(adminForTenant(gupshup, evoEnv)).toBeNull();
  });
});

describe("adminForTenant", () => {
  const calls: string[] = [];
  const fetchOk = (status: number, body: unknown = {}) =>
    vi.fn(async (url: string, init?: { method?: string }) => {
      calls.push(`${init?.method} ${url}`);
      return new Response(JSON.stringify(body), { status });
    });

  it("meta sem META_GRAPH_VERSION no ambiente não tem administração", () => {
    expect(adminForTenant(meta(true), evoEnv)).toBeNull();
  });
  it("evolution sem env: null", () => {
    expect(adminForTenant(evo("salao-1"), {} as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
  it("evolution sem instância: estado 'none', sem número e desconectar não faz nada", async () => {
    const a = adminForTenant(evo(null), evoEnv)!;
    expect(await a.state()).toBe("none");
    expect(await a.number()).toBeNull();
    await expect(a.disconnect()).resolves.toBeUndefined();
  });
  it("evolution com instância fala só da instância do salão; disconnect = logout + remove", async () => {
    calls.length = 0;
    const f = fetchOk(200, { instance: { state: "open" } });
    vi.stubGlobal("fetch", f);
    try {
      const a = adminForTenant(evo("salao-1"), evoEnv)!;
      expect(await a.state()).toBe("open");
      await a.disconnect();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(calls).toEqual([
      "GET http://evo.local/instance/connectionState/salao-1",
      "DELETE http://evo.local/instance/logout/salao-1",
      "DELETE http://evo.local/instance/delete/salao-1",
    ]);
  });
});
