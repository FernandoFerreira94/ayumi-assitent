import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  adminForTenant,
  chargedPort,
  isWhatsAppConnected,
  messagingForTenant,
  paidByBubbly,
  type WaTenant,
} from "@/features/messaging/provider";
import { fakePort } from "../fake-port";

const usage = vi.hoisted(() => ({
  reserveUsage: vi.fn(async () => ({ ok: true as const, id: "u1" })),
  settleUsage: vi.fn(async () => {}),
}));
vi.mock("@/features/messaging/usage", () => usage);

const evo = (instance: string | null): WaTenant => ({ id: "t1", provider: "evolution", instance, meta: null, gupshup: null });
const meta = (withAccount: boolean): WaTenant => ({
  id: "t2",
  provider: "meta",
  instance: null,
  gupshup: null,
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

describe("salão gupshup", () => {
  // Carrega a instância antiga e a Evolution está configurada: mesmo assim nada pode sair por ela
  const account: NonNullable<WaTenant["gupshup"]> = {
    appId: "app-1",
    connectedAt: new Date("2026-12-01T00:00:00Z"),
    disconnectedAt: null,
  };
  const gupshup = (over: Partial<typeof account> | null = {}): WaTenant => ({
    id: "t3",
    provider: "gupshup",
    instance: "velha",
    meta: null,
    gupshup: over && { ...account, ...over },
  });
  const on = { ...evoEnv, WHATSAPP_GUPSHUP_ENABLED: "1" } as unknown as NodeJS.ProcessEnv;
  const offline = [gupshup(null), gupshup({ connectedAt: null }), gupshup({ disconnectedAt: new Date() })];

  it("conectado só com connected_at e sem disconnected_at", () => {
    expect(isWhatsAppConnected(gupshup())).toBe(true);
    for (const t of offline) expect(isWhatsAppConnected(t)).toBe(false);
  });

  it("chave desligada, sem conta, sem conectar ou desconectado: sem porta", async () => {
    expect(await messagingForTenant(gupshup(), evoEnv)).toBeNull();
    for (const t of offline) expect(await messagingForTenant(t, on)).toBeNull();
  });

  it("conectado e com a chave ligada: porta que nunca sai pela instância antiga da Evolution", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    try {
      const port = (await messagingForTenant(gupshup(), on))!;
      expect(port).not.toBeNull();
      // Sem banco aqui a consulta da janela falha: nada pode ter saído, nem pela Evolution
      await expect(port.sendText("+5511999990001", "oi")).rejects.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("administração: sem conta é null; desconectado responde close sem chamar ninguém", async () => {
    expect(adminForTenant(gupshup(null), on)).toBeNull();
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    try {
      const off = adminForTenant(gupshup({ disconnectedAt: new Date() }), on)!;
      expect(await off.state()).toBe("close");
      expect(await off.number()).toBeNull();
      expect(await adminForTenant(gupshup({ connectedAt: null }), on)!.state()).toBe("connecting");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(f).not.toHaveBeenCalled();
  });
});

describe("saldo de mensagens", () => {
  beforeEach(() => vi.clearAllMocks());
  const port = () => fakePort({ sendText: async () => ({ id: "wamid" }) });

  it("só a Bubbly paga o envio do gupshup", () => {
    expect(["evolution", "meta", "gupshup"].map((p) => paidByBubbly(p as WaTenant["provider"]))).toEqual([
      false,
      false,
      true,
    ]);
  });

  it("gupshup reserva e acerta no saldo do próprio salão", async () => {
    await chargedPort({ id: "t3", provider: "gupshup" }, port()).sendText("+5511999990001", "oi");
    expect(usage.reserveUsage).toHaveBeenCalledWith("t3", "notice", expect.any(Date));
    expect(usage.settleUsage).toHaveBeenCalledWith("u1", { status: "sent", externalId: "wamid" });
  });

  it("evolution e meta usam a própria porta, sem reservar", () => {
    for (const provider of ["evolution", "meta"] as const) {
      const raw = port();
      expect(chargedPort({ id: "t", provider }, raw)).toBe(raw);
    }
  });

  it("a porta da Evolution envia sem reservar", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ key: { id: "e1" } }), { status: 201 })));
    try {
      await (await messagingForTenant(evo("salao-1"), evoEnv))!.sendText("+5511999990001", "oi");
    } finally {
      vi.unstubAllGlobals();
    }
    expect(usage.reserveUsage).not.toHaveBeenCalled();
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
