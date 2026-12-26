import { beforeEach, describe, expect, it, vi } from "vitest";
import { WhatsAppAdminError } from "@/features/messaging/evolution-admin";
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

// Banco de mentira: nenhum teste daqui pode chegar num banco de verdade, mesmo com DATABASE_URL no ambiente
const db = vi.hoisted(() => ({
  /** A conta Gupshup do salão, como o token do app a lê. */
  account: { appId: "app-1", appToken: null as string | null, appTokenExpiresAt: null as Date | null },
  updates: [] as Record<string, unknown>[],
  lockError: null as Error | null,
}));
vi.mock("@/db/client", () => {
  const tx = {
    select: () => ({
      from: () => ({
        where: async () => [db.account],
        // Janela de 24h: a cliente acabou de escrever
        innerJoin: () => ({ where: async () => [{ at: new Date() }] }),
      }),
    }),
    execute: async () => {
      if (db.lockError) throw db.lockError;
    },
    update: () => ({ set: (v: Record<string, unknown>) => ({ where: async () => void db.updates.push(v) }) }),
  };
  return { getDb: () => tx, withTenant: async (_: string, fn: (t: unknown) => unknown) => fn(tx) };
});
vi.mock("@/features/google/token-crypto", () => ({
  readToken: async (v: string | null) => v,
  writeToken: async (v: string) => v,
}));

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
  const on = { ...evoEnv, WHATSAPP_GUPSHUP_ENABLED: "1", GUPSHUP_PARTNER_TOKEN: "geral" } as unknown as NodeJS.ProcessEnv;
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
    const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ messages: [{ id: "gs-1" }] })));
    vi.stubGlobal("fetch", f);
    db.account = { appId: "app-1", appToken: "sk_app", appTokenExpiresAt: new Date(Date.now() + 20 * 3_600_000) };
    try {
      const port = (await messagingForTenant(gupshup(), on))!;
      expect(await port.sendText("+5511999990001", "oi")).toEqual({ id: "gs-1" });
    } finally {
      vi.unstubAllGlobals();
    }
    expect(f.mock.calls.map(([url]) => url)).toEqual(["https://partner.gupshup.io/partner/app/app-1/v3/message"]);
  });

  describe("desconectar quando o token do app falha", () => {
    const env = { GUPSHUP_PARTNER_TOKEN: "geral" } as unknown as NodeJS.ProcessEnv;
    const json = (status: number) => async () => new Response(JSON.stringify({ message: "+5511999990001" }), { status });
    const disconnect = async (answer: (url: string) => Promise<Response>, e: NodeJS.ProcessEnv = env) => {
      const f = vi.fn<typeof fetch>((url) => answer(String(url)));
      vi.stubGlobal("fetch", f);
      const log = vi.spyOn(console, "log").mockImplementation(() => {});
      try {
        const error = await adminForTenant(gupshup(), e)!
          .disconnect()
          .then(
            () => null,
            (x: Error) => x,
          );
        return { error, urls: f.mock.calls.map(([url]) => url) };
      } finally {
        log.mockRestore();
        vi.unstubAllGlobals();
      }
    };
    const tokenUrl = "https://partner.gupshup.io/partner/app/app-1/token";

    beforeEach(() => {
      db.account = { appId: "app-1", appToken: null, appTokenExpiresAt: null };
      db.updates = [];
      db.lockError = null;
    });

    it.each([
      ["500", json(500)],
      ["401 (o token geral é que não vale)", json(401)],
      [
        "rede",
        async () => {
          throw new TypeError("fetch failed");
        },
      ],
      ["resposta sem token", json(200)],
    ])("%s: erro de administração e o salão continua conectado", async (_, answer) => {
      const { error, urls } = await disconnect(answer);
      expect(error).toBeInstanceOf(WhatsAppAdminError);
      expect(error!.message).not.toMatch(/999990001|geral/);
      expect(urls).toEqual([tokenUrl]);
      expect(db.updates).toEqual([]);
    });

    // Exclusão e limpeza de conta engolem o erro e apagam os dados: a sessão antiga não pode sobrar na Evolution
    const withEvo = { ...evoEnv, GUPSHUP_PARTNER_TOKEN: "geral" } as unknown as NodeJS.ProcessEnv;
    const oldInstance = ["http://evo.local/instance/logout/velha", "http://evo.local/instance/delete/velha"];

    it.each([500, 401])("%i no token: a instância antiga sai mesmo assim; lança e não marca desligado", async (status) => {
      const { error, urls } = await disconnect(json(status), withEvo);
      expect(error).toBeInstanceOf(WhatsAppAdminError);
      expect(urls).toEqual([...oldInstance, tokenUrl]);
      expect(db.updates).toEqual([]);
    });

    it("token ok: limpa a instância antiga uma vez só, cancela a inscrição e marca desligado", async () => {
      const { error, urls } = await disconnect(async () => new Response(JSON.stringify({ token: "sk_app" })), withEvo);
      expect(error).toBeNull();
      expect(urls).toEqual([...oldInstance, tokenUrl, "https://partner.gupshup.io/partner/app/app-1/subscription"]);
      expect(db.updates.at(-1)).toMatchObject({ disconnectReason: "OWNER" });
    });

    it("lock_timeout: erro de administração, sem rede, e o salão continua conectado", async () => {
      db.lockError = Object.assign(new Error("params: +5511999990001"), { code: "55P03" });
      const { error, urls } = await disconnect(json(500));
      expect(error).toBeInstanceOf(WhatsAppAdminError);
      expect(error!.message).not.toMatch(/999990001|geral/);
      expect(urls).toEqual([]);
      expect(db.updates).toEqual([]);
    });

    it.each([403, 404])("%i no token: não há o que cancelar, só marca como desligado", async (status) => {
      const { error, urls } = await disconnect(json(status));
      expect(error).toBeNull();
      expect(urls).toEqual([tokenUrl]);
      expect(db.updates).toEqual([expect.objectContaining({ disconnectReason: "OWNER", appToken: null })]);
    });

    it("sem token geral (null): só marca como desligado, sem rede", async () => {
      const { error, urls } = await disconnect(json(500), {} as unknown as NodeJS.ProcessEnv);
      expect(error).toBeNull();
      expect(urls).toEqual([]);
      expect(db.updates).toEqual([expect.objectContaining({ disconnectReason: "OWNER" })]);
    });
  });

  it("chave desligada: estado indisponível e sem número, sem chamar a Gupshup", async () => {
    db.account = { appId: "app-1", appToken: "sk_app", appTokenExpiresAt: new Date(Date.now() + 20 * 3_600_000) };
    const f = vi.fn<typeof fetch>(async () => new Response(JSON.stringify({ healthy: "true", phone: "5511999990001" })));
    vi.stubGlobal("fetch", f);
    try {
      for (const flag of [undefined, "0"]) {
        const env = { GUPSHUP_PARTNER_TOKEN: "geral", WHATSAPP_GUPSHUP_ENABLED: flag } as unknown as NodeJS.ProcessEnv;
        for (const t of [gupshup(), gupshup({ disconnectedAt: new Date() })]) {
          const a = adminForTenant(t, env)!;
          await expect(a.state()).rejects.toBeInstanceOf(WhatsAppAdminError);
          expect(await a.number()).toBeNull();
        }
      }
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
