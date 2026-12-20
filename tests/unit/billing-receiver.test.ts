// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MpAuthError, type MpTokens } from "@/features/payments/gateway";
import { readToken, writeToken } from "@/features/google/token-crypto";
import {
  reportReceiverRefusal,
  resolveBillingToken,
  saveReceiver,
  type ReceiverDeps,
  type ReceiverRow,
  type ReceiverStore,
} from "@/features/billing/receiver";

const NOW = new Date("2026-12-17T12:00:00Z");
const DAY = 86_400_000;

function memoryStore(initial: ReceiverRow | null, cards = 0): ReceiverStore & { row: ReceiverRow | null } {
  const s = {
    row: initial,
    get: async () => s.row,
    save: async (r: ReceiverRow) => {
      s.row = r;
    },
    markError: async (code: string, at: Date) => {
      if (s.row) s.row = { ...s.row, lastError: code, lastErrorAt: at };
    },
    countCardSubscriptions: async () => cards,
  };
  return s;
}

async function row(over: Partial<ReceiverRow> = {}): Promise<ReceiverRow> {
  return {
    mpUserId: "1234564821",
    displayName: "WebCode Software",
    accountHint: "4821",
    accessToken: await writeToken("SAVED-ACCESS"),
    refreshToken: await writeToken("SAVED-REFRESH"),
    expiresAt: new Date(NOW.getTime() + 100 * DAY),
    liveMode: true,
    connectedAt: new Date(NOW.getTime() - 10 * DAY),
    lastError: null,
    lastErrorAt: null,
    ...over,
  };
}

const tokens = (over: Partial<MpTokens> = {}): MpTokens => ({
  accessToken: "NEW-ACCESS",
  refreshToken: "NEW-REFRESH",
  publicKey: null,
  userId: "999990001",
  liveMode: true,
  expiresAt: new Date(NOW.getTime() + 180 * DAY),
  ...over,
});

function deps(store: ReceiverStore, over: Partial<ReceiverDeps> = {}): ReceiverDeps {
  return {
    store,
    env: { MP_BILLING_ACCESS_TOKEN: "ENV-TOKEN" },
    refresh: vi.fn(async () => tokens({ userId: "1234564821" })),
    notify: vi.fn(async () => {}),
    now: () => NOW,
    ...over,
  };
}

beforeEach(() => {
  process.env.BETTER_AUTH_SECRET = "segredo-de-teste-receiver";
});

describe("resolveBillingToken", () => {
  it("sem linha usa a variável do servidor", async () => {
    const r = await resolveBillingToken(deps(memoryStore(null)));
    expect(r).toEqual({ token: "ENV-TOKEN", source: "env" });
  });

  it("sem linha e sem variável não tem token", async () => {
    expect(await resolveBillingToken(deps(memoryStore(null), { env: {} }))).toBeNull();
  });

  it("com linha usa o token salvo (decifrado), mesmo com a variável definida", async () => {
    const r = await resolveBillingToken(deps(memoryStore(await row())));
    expect(r).toEqual({ token: "SAVED-ACCESS", source: "receiver" });
  });

  it("renova antes de vencer e grava os tokens novos cifrados", async () => {
    const store = memoryStore(await row({ expiresAt: new Date(NOW.getTime() + 10 * DAY) }));
    const d = deps(store);
    const r = await resolveBillingToken(d);
    expect(d.refresh).toHaveBeenCalledWith("SAVED-REFRESH");
    expect(r).toEqual({ token: "NEW-ACCESS", source: "receiver" });
    expect(store.row?.accessToken).not.toBe("NEW-ACCESS");
    expect(await readToken(store.row!.accessToken)).toBe("NEW-ACCESS");
    expect(store.row!.expiresAt.getTime()).toBe(NOW.getTime() + 180 * DAY);
  });

  it("renovação recusada: grava last_error, avisa o admin e não cai na variável", async () => {
    const store = memoryStore(await row({ expiresAt: new Date(NOW.getTime() + 10 * DAY) }));
    const d = deps(store, {
      refresh: vi.fn(async () => {
        throw new MpAuthError();
      }),
    });
    expect(await resolveBillingToken(d)).toBeNull();
    expect(store.row?.lastError).toBe("auth_refused");
    expect(d.notify).toHaveBeenCalledTimes(1);
  });

  it("conta já marcada com erro não devolve token até reconectar", async () => {
    const store = memoryStore(await row({ lastError: "auth_refused", lastErrorAt: NOW }));
    expect(await resolveBillingToken(deps(store))).toBeNull();
  });
});

describe("reportReceiverRefusal (401/403 do Mercado Pago)", () => {
  it("grava last_error e manda uma notificação ao admin", async () => {
    const store = memoryStore(await row());
    const d = deps(store);
    await reportReceiverRefusal(d);
    expect(store.row?.lastError).toBe("auth_refused");
    expect(store.row?.lastErrorAt).toEqual(NOW);
    expect(d.notify).toHaveBeenCalledTimes(1);
  });

  it("não repete a notificação enquanto o erro já está marcado", async () => {
    const store = memoryStore(await row({ lastError: "auth_refused", lastErrorAt: NOW }));
    const d = deps(store);
    await reportReceiverRefusal(d);
    expect(d.notify).not.toHaveBeenCalled();
  });

  it("sem conta conectada (só a variável) não grava nada", async () => {
    const d = deps(memoryStore(null));
    await reportReceiverRefusal(d);
    expect(d.notify).not.toHaveBeenCalled();
  });
});

describe("saveReceiver", () => {
  it("primeira conexão: grava cifrado, limpa erro e diz que foi conectada", async () => {
    const store = memoryStore(null);
    const r = await saveReceiver(deps(store), tokens(), { name: "WebCode Software" });
    expect(r).toEqual({ ok: true, kind: "connected" });
    expect(store.row?.mpUserId).toBe("999990001");
    expect(store.row?.accountHint).toBe("0001");
    expect(store.row?.lastError).toBeNull();
    expect(await readToken(store.row!.refreshToken)).toBe("NEW-REFRESH");
  });

  it("troca com assinatura ativa no cartão devolve BILLING_RECEIVER_LOCKED e não grava", async () => {
    const old = await row();
    const store = memoryStore(old, 12);
    const r = await saveReceiver(deps(store), tokens(), { name: null });
    expect(r).toEqual({ ok: false, code: "BILLING_RECEIVER_LOCKED", cards: 12 });
    expect(store.row).toBe(old);
  });

  it("troca sem assinatura no cartão vale e conta como changed", async () => {
    const store = memoryStore(await row(), 0);
    const r = await saveReceiver(deps(store), tokens(), { name: null });
    expect(r).toEqual({ ok: true, kind: "changed" });
    expect(store.row?.mpUserId).toBe("999990001");
  });

  it("reconectar a mesma conta (acesso recusado) é permitido mesmo com assinaturas no cartão", async () => {
    const store = memoryStore(await row({ lastError: "auth_refused", lastErrorAt: NOW }), 12);
    const r = await saveReceiver(deps(store), tokens({ userId: "1234564821" }), { name: null });
    expect(r).toEqual({ ok: true, kind: "connected" });
    expect(store.row?.lastError).toBeNull();
  });

  it("primeira conexão de conta diferente da variável com cartões ativos também é travada", async () => {
    const d = deps(memoryStore(null, 3), { env: { MP_BILLING_ACCESS_TOKEN: "x", MP_BILLING_COLLECTOR_ID: "111" } });
    const r = await saveReceiver(d, tokens(), { name: null });
    expect(r).toMatchObject({ ok: false, code: "BILLING_RECEIVER_LOCKED" });
  });

  it("primeira conexão da mesma conta da variável com cartões ativos passa", async () => {
    const d = deps(memoryStore(null, 3), { env: { MP_BILLING_ACCESS_TOKEN: "x", MP_BILLING_COLLECTOR_ID: "999990001" } });
    expect(await saveReceiver(d, tokens(), { name: null })).toEqual({ ok: true, kind: "connected" });
  });
});
