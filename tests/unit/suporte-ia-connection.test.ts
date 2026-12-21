import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WaState } from "@/features/messaging/evolution-admin";
import { bolhaWebhookUrl } from "@/features/messaging/webhook-url";
import { canEnableAgent, pairSupport } from "@/features/suporte-ia/connection";
import { supportWaLabel } from "@/features/suporte-ia/wa-label";

const ENV = { BETTER_AUTH_URL: "https://app.test/", BETTER_AUTH_SECRET: "segredo" };
const webhook = (instance: string) => bolhaWebhookUrl(instance, ENV as unknown as NodeJS.ProcessEnv);
const noSleep = async () => {};

function fakeAdmin(state: WaState = "none") {
  return {
    create: vi.fn(),
    pair: vi.fn().mockResolvedValue({ pairingCode: "NEW00001", qr: "qr-1" }),
    state: vi.fn().mockResolvedValue(state),
    logout: vi.fn(),
    remove: vi.fn(),
    number: vi.fn(),
    setWebhook: vi.fn(),
  };
}

describe("bolhaWebhookUrl", () => {
  it("aponta para a rota da Bolha, não para a dos salões", () => {
    const url = webhook("bolha-suporte");
    expect(url).toMatch(/^https:\/\/app\.test\/api\/whatsapp\/bolha\?token=[0-9a-f]{40}$/);
    expect(url).not.toContain("/api/whatsapp/webhook");
  });

  it("sem BETTER_AUTH_URL não há URL", () => {
    expect(bolhaWebhookUrl("x", { BETTER_AUTH_SECRET: "s" } as unknown as NodeJS.ProcessEnv)).toBeNull();
  });
});

describe("pairSupport", () => {
  beforeEach(() => vi.clearAllMocks());

  it("instância nova: devolve o código e aponta o webhook para /api/whatsapp/bolha", async () => {
    const admin = fakeAdmin("none");
    const r = await pairSupport(admin, "bolha-suporte", "+5511987654321", null, { webhook, sleep: noSleep });
    expect(r).toEqual({ pairingCode: "NEW00001", qr: "qr-1" });
    expect(admin.create).toHaveBeenCalledWith("bolha-suporte");
    expect(admin.setWebhook).toHaveBeenCalledTimes(1);
    const [instance, url] = admin.setWebhook.mock.calls[0];
    expect(instance).toBe("bolha-suporte");
    expect(url).toMatch(/\/api\/whatsapp\/bolha\?token=/);
  });

  it("já conectado: não derruba a conexão e avisa que está conectado", async () => {
    const admin = fakeAdmin("open");
    expect(await pairSupport(admin, "bolha-suporte", "+5511987654321", null, { webhook, sleep: noSleep })).toEqual({
      connected: true,
    });
    expect(admin.logout).not.toHaveBeenCalled();
    expect(admin.create).not.toHaveBeenCalled();
  });

  it("telefone inválido: erro de telefone e a Evolution nem é chamada", async () => {
    const admin = fakeAdmin();
    expect(await pairSupport(admin, "bolha-suporte", "123", null, { webhook, sleep: noSleep })).toEqual({
      error: "phone",
    });
    expect(admin.state).not.toHaveBeenCalled();
  });

  it("dois pedidos ao mesmo tempo viram uma renovação só", async () => {
    const admin = fakeAdmin("none");
    const deps = { webhook, sleep: noSleep };
    const [a, b] = await Promise.all([
      pairSupport(admin, "bolha-suporte", "+5511987654321", null, deps),
      pairSupport(admin, "bolha-suporte", "+5511987654321", null, deps),
    ]);
    expect(a).toEqual(b);
    expect(admin.create).toHaveBeenCalledTimes(1);
  });

  it("sem URL pública, ainda devolve o código (só não mexe no webhook)", async () => {
    const admin = fakeAdmin("none");
    const r = await pairSupport(admin, "bolha-suporte", "+5511987654321", null, { webhook: () => null, sleep: noSleep });
    expect(r).toEqual({ pairingCode: "NEW00001", qr: "qr-1" });
    expect(admin.setWebhook).not.toHaveBeenCalled();
  });
});

describe("canEnableAgent", () => {
  it.each([
    ["open", true],
    ["connecting", false],
    ["close", false],
    ["none", false],
  ] as const)("%s -> %s", (state, expected) => {
    expect(canEnableAgent(state)).toBe(expected);
  });
});

describe("supportWaLabel", () => {
  it.each([
    ["open", "Conectado", "ok"],
    ["connecting", "Aguardando o código", "wait"],
    ["close", "Desconectado", "off"],
    ["none", "Desconectado", "off"],
    ["missing", "Falta configurar a Evolution no servidor", "off"],
  ] as const)("%s", (state, text, tone) => {
    expect(supportWaLabel(state)).toEqual({ text, tone });
  });
});

// ---- Ações de servidor (admin) ----
const calls = { setAgent: vi.fn(), audit: vi.fn() };
const admin = fakeAdmin();
let evolution: typeof admin | null = admin;
vi.mock("@/features/admin/guard", () => ({ requireAdmin: async () => ({ userId: "adm", sessionId: "s" }) }));
vi.mock("@/features/admin/audit", () => ({ logAdminAccess: (a: unknown) => calls.audit(a) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/features/support/contact", () => ({
  getSupportPhone: async () => "+5511987654321",
  getSupportAgentEnabled: async () => false,
  setSupportAgentEnabled: (...a: unknown[]) => calls.setAgent(...a),
}));
vi.mock("@/features/messaging/evolution-admin", async (orig) => ({
  ...(await orig<typeof import("@/features/messaging/evolution-admin")>()),
  adminFromEnv: () => evolution,
}));

describe("ações do suporte (admin)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    Object.values(admin).forEach((f) => f.mockReset());
    admin.state.mockResolvedValue("close");
    admin.pair.mockResolvedValue({ pairingCode: "NEW00001", qr: null });
    evolution = admin;
    process.env.BOLHA_INSTANCE = "bolha-suporte";
    process.env.BETTER_AUTH_URL = "https://app.test";
    process.env.BETTER_AUTH_SECRET = "segredo";
  });

  it("ligar a IA com o número desconectado é recusado e a chave não muda", async () => {
    const { setSupportAgent } = await import("@/features/suporte-ia/admin-actions");
    expect(await setSupportAgent(true)).toEqual({ ok: false, code: "VALIDATION", field: "state" });
    expect(calls.setAgent).not.toHaveBeenCalled();
  });

  it("ligar com o número conectado grava a chave e registra", async () => {
    admin.state.mockResolvedValue("open");
    const { setSupportAgent } = await import("@/features/suporte-ia/admin-actions");
    expect(await setSupportAgent(true)).toEqual({ ok: true });
    expect(calls.setAgent).toHaveBeenCalledWith(true, "adm");
    expect(calls.audit).toHaveBeenCalledWith({ userId: "adm", action: "support_agent_on" });
  });

  it("desligar sempre pode, mesmo sem Evolution", async () => {
    evolution = null;
    const { setSupportAgent } = await import("@/features/suporte-ia/admin-actions");
    expect(await setSupportAgent(false)).toEqual({ ok: true });
    expect(calls.setAgent).toHaveBeenCalledWith(false, "adm");
    expect(calls.audit).toHaveBeenCalledWith({ userId: "adm", action: "support_agent_off" });
  });

  it("sem BOLHA_INSTANCE o status diz o que falta e nenhuma ação mexe na Evolution", async () => {
    delete process.env.BOLHA_INSTANCE;
    const a = await import("@/features/suporte-ia/admin-actions");
    expect(await a.supportWhatsappStatus()).toEqual({ ok: true, data: { missing: "instance" } });
    expect(await a.pairSupportWhatsapp()).toMatchObject({ ok: false, code: "WHATSAPP_UNAVAILABLE" });
    expect(await a.disconnectSupportWhatsapp()).toMatchObject({ ok: false, code: "WHATSAPP_UNAVAILABLE" });
    expect(admin.state).not.toHaveBeenCalled();
  });

  it("sem Evolution o status aponta a Evolution", async () => {
    evolution = null;
    const a = await import("@/features/suporte-ia/admin-actions");
    expect(await a.supportWhatsappStatus()).toEqual({ ok: true, data: { missing: "evolution" } });
  });

  it("status conectado devolve número, chave e religa o webhook do suporte", async () => {
    admin.state.mockResolvedValue("open");
    const a = await import("@/features/suporte-ia/admin-actions");
    expect(await a.supportWhatsappStatus()).toEqual({
      ok: true,
      data: { state: "open", agentEnabled: false, phone: "+5511987654321" },
    });
    expect(admin.setWebhook.mock.calls[0][1]).toMatch(/\/api\/whatsapp\/bolha\?token=/);
  });

  it("gerar código usa o número salvo e a instância do servidor, e registra sem telefone", async () => {
    const a = await import("@/features/suporte-ia/admin-actions");
    expect(await a.pairSupportWhatsapp("OLD00001")).toEqual({ ok: true, data: { pairingCode: "NEW00001", qr: null } });
    expect(admin.pair).toHaveBeenCalledWith("bolha-suporte", "+5511987654321");
    expect(calls.audit).toHaveBeenCalledWith({ userId: "adm", action: "support_wa_pair" });
  });

  it("desconectar faz logout da instância do suporte e registra", async () => {
    const a = await import("@/features/suporte-ia/admin-actions");
    expect(await a.disconnectSupportWhatsapp()).toEqual({ ok: true });
    expect(admin.logout).toHaveBeenCalledWith("bolha-suporte");
    expect(calls.audit).toHaveBeenCalledWith({ userId: "adm", action: "support_wa_disconnect" });
  });
});
