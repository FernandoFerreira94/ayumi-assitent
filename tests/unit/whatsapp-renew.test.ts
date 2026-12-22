import { beforeEach, describe, expect, it, vi } from "vitest";
import { evolutionAdmin, WhatsAppAdminError, type WaState } from "@/features/messaging/evolution-admin";
import { instanceName, pairInstance, renewOnce, renewPairing } from "@/features/whatsapp/core";

const A = "aaaaaaaa-1111-4111-8111-111111111111";
const B = "bbbbbbbb-2222-4222-8222-222222222222";
const noSleep = async () => {};

/**
 * Evolution 2.3.7 de mentira, no nível do HTTP, com o comportamento lido no código-fonte:
 * - connect com a instância em "connecting" devolve o código guardado (não pede outro);
 * - logout fecha a sessão, mas o estado só vira "close" um instante depois;
 * - connect com "close" abre um socket novo, e o código novo só aparece depois (o guardado ainda é o antigo).
 */
function fakeEvolution(initial: Record<string, { state: WaState; code: string }>) {
  const db = structuredClone(initial);
  const pendingClose = new Set<string>();
  const reopened = new Map<string, number>();
  let fresh = 0;
  const calls: string[] = [];
  const json = (status: number, body?: unknown) => ({ ok: status < 300, status, json: async () => body }) as Response;
  const f = vi.fn(async (url: string, init: RequestInit) => {
    const { pathname } = new URL(url);
    const [, , action, name] = pathname.split("/");
    calls.push(`${init.method} ${action} ${name ?? ""}`.trim());
    const inst = db[name];
    if (action === "create") {
      const created = (JSON.parse(String(init.body)) as { instanceName: string }).instanceName;
      if (db[created]) return json(403);
      db[created] = { state: "close", code: "INIT0000" };
      return json(201);
    }
    if (!inst) return json(404);
    if (action === "connectionState") {
      if (pendingClose.delete(name)) return json(200, { instance: { state: "connecting" } }); // ainda fechando
      return json(200, { instance: { state: inst.state } });
    }
    if (action === "logout") {
      if (inst.state === "close") return json(400);
      pendingClose.add(name);
      inst.state = "close";
      return json(200);
    }
    if (action === "connect") {
      if (inst.state === "close") {
        inst.state = "connecting";
        reopened.set(name, 0);
      } else if (reopened.has(name)) {
        // Socket novo: o código novo chega na 2ª consulta depois de reabrir
        const n = (reopened.get(name) ?? 0) + 1;
        reopened.set(name, n);
        if (n === 1) inst.code = `NEW${String(++fresh).padStart(5, "0")}`;
      }
      return json(200, { pairingCode: inst.code, code: `qr-${inst.code}` });
    }
    return json(500);
  });
  return {
    db,
    calls,
    admin: evolutionAdmin({ baseUrl: "https://evo.test", apiKey: "k" }, f as unknown as typeof fetch),
  };
}

describe("Gerar novo código (renewPairing)", () => {
  it("faz logout, reconecta e só devolve quando vem um código diferente do que estava na tela", async () => {
    const evo = fakeEvolution({ [instanceName(A)]: { state: "connecting", code: "OLD11111" } });
    const r = await renewPairing(evo.admin, A, "(11) 98765-4321", { previous: "OLD11111", sleep: noSleep });
    expect(r).toMatchObject({ ok: true, instance: instanceName(A) });
    if (!r.ok) throw new Error();
    expect(r.pairingCode).not.toBe("OLD11111");
    expect(r.pairingCode).toMatch(/^NEW/);
    expect(r.qr).toBe(`qr-${r.pairingCode}`);
    const logoutAt = evo.calls.indexOf(`DELETE logout ${instanceName(A)}`);
    expect(logoutAt).toBeGreaterThan(0);
    // Pede o código de novo só depois do logout
    expect(evo.calls.slice(logoutAt).some((c) => c.startsWith("GET connect"))).toBe(true);
  });

  it("só mexe na instância do estúdio da sessão (outro estúdio fica intacto)", async () => {
    const evo = fakeEvolution({
      [instanceName(A)]: { state: "connecting", code: "OLD11111" },
      [instanceName(B)]: { state: "open", code: "BBBB2222" },
    });
    await renewPairing(evo.admin, A, "(11) 98765-4321", { previous: "OLD11111", sleep: noSleep });
    expect(evo.calls.every((c) => !c.includes(instanceName(B)))).toBe(true);
    expect(evo.db[instanceName(B)]).toEqual({ state: "open", code: "BBBB2222" });
  });

  it("já conectado: não derruba a conexão", async () => {
    const evo = fakeEvolution({ [instanceName(A)]: { state: "open", code: "X" } });
    expect(await renewPairing(evo.admin, A, "(11) 98765-4321", { sleep: noSleep })).toEqual({
      ok: false,
      reason: "open",
    });
    expect(evo.calls.some((c) => c.startsWith("DELETE"))).toBe(false);
  });

  it("telefone inválido não chama a Evolution", async () => {
    const evo = fakeEvolution({});
    expect(await renewPairing(evo.admin, A, "123", { sleep: noSleep })).toEqual({ ok: false, reason: "phone" });
    expect(evo.calls).toEqual([]);
  });

  it("se a Evolution insiste no mesmo código, desiste com erro (a tela mostra Tentar de novo)", async () => {
    const admin = {
      create: vi.fn(),
      pair: vi.fn().mockResolvedValue({ pairingCode: "OLD11111", qr: null }),
      state: vi.fn().mockResolvedValue("connecting"),
      logout: vi.fn(),
      remove: vi.fn(),
      number: vi.fn(),
      setWebhook: vi.fn(),
    };
    await expect(
      renewPairing(admin, A, "(11) 98765-4321", { previous: "OLD11111", sleep: noSleep, freshMs: 3000 }),
    ).rejects.toBeInstanceOf(WhatsAppAdminError);
    expect(admin.logout).toHaveBeenCalledWith(instanceName(A));
  });

  it("falha do logout vira erro (não segue com código velho)", async () => {
    const admin = {
      create: vi.fn(),
      pair: vi.fn().mockResolvedValue({ pairingCode: "OLD11111", qr: null }),
      state: vi.fn().mockResolvedValue("connecting"),
      logout: vi.fn().mockRejectedValue(new WhatsAppAdminError("500")),
      remove: vi.fn(),
      number: vi.fn(),
      setWebhook: vi.fn(),
    };
    await expect(renewPairing(admin, A, "(11) 98765-4321", { sleep: noSleep })).rejects.toBeInstanceOf(
      WhatsAppAdminError,
    );
  });

  it("instância fechada (ou inexistente): cria se preciso e pede o código sem logout", async () => {
    const evo = fakeEvolution({});
    const admin = { ...evo.admin, state: vi.fn().mockResolvedValue("none"), create: vi.fn(), logout: vi.fn() };
    admin.pair = vi.fn().mockResolvedValue({ pairingCode: "ZZZZ9999", qr: null });
    expect(await renewPairing(admin, A, "(11) 98765-4321", { sleep: noSleep })).toMatchObject({
      ok: true,
      pairingCode: "ZZZZ9999",
    });
    expect(admin.create).toHaveBeenCalledWith(instanceName(A));
    expect(admin.logout).not.toHaveBeenCalled();
  });
});

describe("pairInstance (instância qualquer, ex.: a do suporte)", () => {
  it("cria a instância que não existe e devolve o código para o nome dado", async () => {
    const evo = fakeEvolution({});
    const r = await pairInstance(evo.admin, "bolha-suporte", "(11) 98765-4321", { sleep: noSleep });
    expect(r).toEqual({ ok: true, instance: "bolha-suporte", pairingCode: expect.any(String), qr: expect.anything() });
  });
});

describe("cliques repetidos (renewOnce)", () => {
  it("duas renovações ao mesmo tempo do mesmo estúdio viram uma só", async () => {
    let release!: () => void;
    const run = vi.fn(
      () =>
        new Promise<{ ok: true; instance: string; pairingCode: string; qr: null }>((r) => {
          release = () => r({ ok: true, instance: "i", pairingCode: "NEW00001", qr: null });
        }),
    );
    const p1 = renewOnce("t1", run);
    const p2 = renewOnce("t1", run);
    release();
    expect(await p1).toBe(await p2);
    expect(run).toHaveBeenCalledTimes(1);
    // Terminou: a próxima roda de novo
    const p3 = renewOnce("t1", run);
    release();
    await p3;
    expect(run).toHaveBeenCalledTimes(2);
  });
});

// ---- Server action: tenant vem da sessão, nunca do cliente ----
const session = { tenantId: A };
const whereArgs: unknown[] = [];
const fakeAdmin = {
  create: vi.fn(),
  pair: vi.fn(),
  state: vi.fn(),
  logout: vi.fn(),
  remove: vi.fn(),
  number: vi.fn(),
  setWebhook: vi.fn(),
};
vi.mock("@/lib/tenant", () => ({
  requireTenant: async () => ({ tenantId: session.tenantId, userId: "u", userName: "U", role: "owner", professionalId: null }),
  requireWritableTenant: async () => ({ tenantId: session.tenantId, userId: "u", userName: "U", role: "owner", professionalId: null }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/whatsapp/webhook", () => ({ ensureWebhook: vi.fn() }));
vi.mock("drizzle-orm", async (orig) => ({
  ...(await orig<typeof import("drizzle-orm")>()),
  eq: (_c: unknown, v: unknown) => ({ eq: v }),
}));
vi.mock("@/db/client", () => ({
  getDb: () => ({ update: () => ({ set: () => ({ where: async (w: unknown) => void whereArgs.push(w) }) }) }),
}));
vi.mock("@/features/messaging/evolution-admin", async (orig) => ({
  ...(await orig<typeof import("@/features/messaging/evolution-admin")>()),
  adminFromEnv: () => fakeAdmin,
}));

describe("renewWhatsappPairing (action)", () => {
  beforeEach(() => {
    whereArgs.length = 0;
    Object.values(fakeAdmin).forEach((f) => f.mockReset());
    fakeAdmin.state.mockResolvedValue("close");
    fakeAdmin.pair.mockResolvedValue({ pairingCode: "NEW00009", qr: "qr" });
  });

  it("usa a instância do estúdio da sessão e grava só nele", async () => {
    const { renewWhatsappPairing } = await import("@/features/whatsapp/actions");
    session.tenantId = B;
    expect(await renewWhatsappPairing("(11) 98765-4321", "OLD11111")).toEqual({
      ok: true,
      data: { pairingCode: "NEW00009", qr: "qr" },
    });
    expect(fakeAdmin.pair).toHaveBeenCalledWith(instanceName(B), "+5511987654321");
    expect(fakeAdmin.pair.mock.calls.every(([i]) => i === instanceName(B))).toBe(true);
    expect(whereArgs).toEqual([{ eq: B }]);
    session.tenantId = A;
  });

  it("erro da Evolution vira WHATSAPP_UNAVAILABLE; telefone ruim vira VALIDATION", async () => {
    const { renewWhatsappPairing } = await import("@/features/whatsapp/actions");
    vi.spyOn(console, "error").mockImplementation(() => {});
    fakeAdmin.state.mockRejectedValueOnce(new WhatsAppAdminError("502"));
    expect(await renewWhatsappPairing("(11) 98765-4321")).toEqual({ ok: false, code: "WHATSAPP_UNAVAILABLE" });
    expect(await renewWhatsappPairing("12")).toMatchObject({ ok: false, code: "VALIDATION", field: "phone" });
    expect(whereArgs).toEqual([]);
  });

  it("Gerar código de conexão com instância ainda em 'connecting': também faz logout antes (código fresco)", async () => {
    const { startWhatsappPairing } = await import("@/features/whatsapp/actions");
    fakeAdmin.state.mockResolvedValueOnce("connecting").mockResolvedValue("close");
    fakeAdmin.pair.mockResolvedValueOnce({ pairingCode: "OLD11111", qr: null });
    fakeAdmin.pair.mockResolvedValue({ pairingCode: "NEW00010", qr: null });
    expect(await startWhatsappPairing("(11) 98765-4321")).toEqual({
      ok: true,
      data: { pairingCode: "NEW00010", qr: null },
    });
    expect(fakeAdmin.logout).toHaveBeenCalledWith(instanceName(A));
    expect(whereArgs).toEqual([{ eq: A }]);
  });

  it("conectou no meio: avisa a tela sem fazer logout", async () => {
    const { renewWhatsappPairing } = await import("@/features/whatsapp/actions");
    fakeAdmin.state.mockResolvedValue("open");
    expect(await renewWhatsappPairing("(11) 98765-4321", "OLD11111")).toEqual({
      ok: true,
      data: { pairingCode: "", qr: null, connected: true },
    });
    expect(fakeAdmin.logout).not.toHaveBeenCalled();
  });
});
