// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { metaAdmin } from "@/features/messaging/meta-admin";
import { WhatsAppAdminError, type WhatsAppAdmin } from "@/features/messaging/evolution-admin";

const TOKEN = "EAAFAKE-token-de-teste";
const base = { graphVersion: "v99.0", wabaId: "waba-1", phoneNumberId: "pn-1", accessToken: TOKEN };

type Call = { method: string; url: string; auth: string | null };
function fakeFetch(respond: (c: Call) => Response) {
  const calls: Call[] = [];
  const f = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const c = {
      method: init?.method ?? "GET",
      url: String(url),
      auth: new Headers(init?.headers).get("authorization"),
    };
    calls.push(c);
    return respond(c);
  });
  return { f: f as unknown as typeof fetch, calls };
}
const json = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

describe("metaAdmin.state", () => {
  it("CONNECTED vira 'open' e consulta só o número do salão com Bearer", async () => {
    const { f, calls } = fakeFetch(() => json(200, { status: "CONNECTED", id: "pn-1" }));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, f).state()).toBe("open");
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe("GET");
    expect(calls[0].url).toBe("https://graph.facebook.com/v99.0/pn-1?fields=status,display_phone_number");
    expect(calls[0].auth).toBe(`Bearer ${TOKEN}`);
  });
  it("401 vira 'close'", async () => {
    const { f } = fakeFetch(() => json(401, { error: { code: 190 } }));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, f).state()).toBe("close");
  });
  it("400 com código 190 (token expirado) vira 'close'", async () => {
    const { f } = fakeFetch(() => json(400, { error: { code: 190, message: "expired" } }));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, f).state()).toBe("close");
  });
  it("outro status (PENDING) ou erro da Meta vira 'connecting'", async () => {
    const a = fakeFetch(() => json(200, { status: "PENDING" }));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, a.f).state()).toBe("connecting");
    const b = fakeFetch(() => json(500, {}));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, b.f).state()).toBe("connecting");
  });
  it("falha de rede lança WhatsAppAdminError sem o token", async () => {
    const f = (async () => {
      throw new Error("boom");
    }) as unknown as typeof fetch;
    const err = await metaAdmin({ ...base, deleteAccount: async () => {} }, f)
      .state()
      .catch((e) => e);
    expect(err).toBeInstanceOf(WhatsAppAdminError);
    expect(String(err.message)).not.toContain(TOKEN);
  });
});

describe("metaAdmin.number", () => {
  it("normaliza o display_phone_number para E.164", async () => {
    const { f } = fakeFetch(() => json(200, { status: "CONNECTED", display_phone_number: "+55 11 98765-4321" }));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, f).number()).toBe("+5511987654321");
  });
  it("aceita só dígitos e devolve null sem número ou com erro", async () => {
    const a = fakeFetch(() => json(200, { display_phone_number: "5511987654321" }));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, a.f).number()).toBe("+5511987654321");
    const b = fakeFetch(() => json(200, {}));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, b.f).number()).toBeNull();
    const c = fakeFetch(() => json(401, {}));
    expect(await metaAdmin({ ...base, deleteAccount: async () => {} }, c.f).number()).toBeNull();
  });
});

describe("metaAdmin.disconnect", () => {
  it("DELETE em /{waba}/subscribed_apps e depois apaga a conta", async () => {
    const order: string[] = [];
    const { f, calls } = fakeFetch((c) => {
      order.push(`${c.method} ${c.url}`);
      return json(200, { success: true });
    });
    await metaAdmin({ ...base, deleteAccount: async () => void order.push("deleteAccount") }, f).disconnect();
    expect(order).toEqual(["DELETE https://graph.facebook.com/v99.0/waba-1/subscribed_apps", "deleteAccount"]);
    expect(calls[0].auth).toBe(`Bearer ${TOKEN}`);
  });
  it("404 conta como feito: não lança e apaga a conta", async () => {
    const deleteAccount = vi.fn(async () => {});
    const { f } = fakeFetch(() => json(404, {}));
    await expect(metaAdmin({ ...base, deleteAccount }, f).disconnect()).resolves.toBeUndefined();
    expect(deleteAccount).toHaveBeenCalledOnce();
  });
  it("token já inválido (401) não trava o encerramento", async () => {
    const deleteAccount = vi.fn(async () => {});
    const { f } = fakeFetch(() => json(401, { error: { code: 190 } }));
    await expect(metaAdmin({ ...base, deleteAccount }, f).disconnect()).resolves.toBeUndefined();
    expect(deleteAccount).toHaveBeenCalledOnce();
  });
  it("sem waba_id não chama a Meta e ainda apaga a conta", async () => {
    const deleteAccount = vi.fn(async () => {});
    const { f, calls } = fakeFetch(() => json(200));
    await metaAdmin({ ...base, wabaId: null, deleteAccount }, f).disconnect();
    expect(calls).toHaveLength(0);
    expect(deleteAccount).toHaveBeenCalledOnce();
  });
  it("erro 500 da Meta lança e NÃO apaga a conta (dá para tentar de novo)", async () => {
    const deleteAccount = vi.fn(async () => {});
    const { f } = fakeFetch(() => json(500, {}));
    await expect(metaAdmin({ ...base, deleteAccount }, f).disconnect()).rejects.toBeInstanceOf(WhatsAppAdminError);
    expect(deleteAccount).not.toHaveBeenCalled();
  });
  it("com instância antiga da Evolution: logout (erro ignorado) + remove, antes da Meta", async () => {
    const calls: string[] = [];
    const legacy: WhatsAppAdmin = {
      logout: async (i: string) => {
        calls.push(`logout ${i}`);
        throw new Error("evolution fora");
      },
      remove: async (i: string) => void calls.push(`remove ${i}`),
    } as unknown as WhatsAppAdmin;
    const { f } = fakeFetch(() => json(200, { success: true }));
    await metaAdmin({ ...base, deleteAccount: async () => {}, legacyEvolution: { admin: legacy, instance: "velha-1" } }, f).disconnect();
    expect(calls).toEqual(["logout velha-1", "remove velha-1"]);
  });
  it("erro ao remover a instância antiga não falha o encerramento", async () => {
    const deleteAccount = vi.fn(async () => {});
    const legacy = {
      logout: async () => {},
      remove: async () => {
        throw new Error("500");
      },
    } as unknown as WhatsAppAdmin;
    const { f } = fakeFetch(() => json(200, { success: true }));
    await expect(
      metaAdmin({ ...base, deleteAccount, legacyEvolution: { admin: legacy, instance: "velha-1" } }, f).disconnect(),
    ).resolves.toBeUndefined();
    expect(deleteAccount).toHaveBeenCalledOnce();
  });
});
