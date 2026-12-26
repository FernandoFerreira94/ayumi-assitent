// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { WhatsAppAdminError, type WhatsAppAdmin } from "@/features/messaging/evolution-admin";
import { gupshupAdmin } from "@/features/messaging/gupshup-admin";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

function mk(respond: (url: string) => Response | Error, o: { token?: string | null; legacy?: WhatsAppAdmin } = {}) {
  const calls: string[] = [];
  const auth: (string | null)[] = [];
  const f = vi.fn(async (url: string, init: RequestInit) => {
    calls.push(`${init.method} ${url.replace("https://partner.gupshup.io", "")}`);
    auth.push(new Headers(init.headers).get("authorization"));
    const r = respond(url);
    if (r instanceof Error) throw r;
    return r;
  });
  const markOff = vi.fn(async () => {});
  const admin = gupshupAdmin(
    {
      appId: "app-1",
      token: async () => (o.token === undefined ? "sk_app" : o.token),
      markOff,
      legacyEvolution: o.legacy && { admin: o.legacy, instance: "velha" },
    },
    f as unknown as typeof fetch,
  );
  return { admin, calls, auth, markOff };
}

describe("gupshupAdmin.state", () => {
  it('healthy "true" é open, com o token puro', async () => {
    const { admin, calls, auth } = mk(() => json({ status: "success", healthy: "true" }));
    expect(await admin.state()).toBe("open");
    expect(calls).toEqual(["GET /partner/app/app-1/health"]);
    expect(auth).toEqual(["sk_app"]);
  });

  it("401 é close; o resto é connecting", async () => {
    expect(await mk(() => json({}, 401)).admin.state()).toBe("close");
    for (const res of [json({ healthy: "false" }), json({}, 500), json({ status: "error" }), new Error("rede")])
      expect(await mk(() => res).admin.state()).toBe("connecting");
  });

  it("sem token não há como conferir: erro, sem rede", async () => {
    const { admin, calls } = mk(() => json({}), { token: null });
    await expect(admin.state()).rejects.toBeInstanceOf(WhatsAppAdminError);
    expect(calls).toEqual([]);
  });
});

describe("gupshupAdmin.number", () => {
  it("lê o phone do waba/info", async () => {
    const { admin, calls } = mk(() => json({ status: "success", wabaInfo: { phone: "+55 11 99999-0001" } }));
    expect(await admin.number()).toBe("+5511999990001");
    expect(calls).toEqual(["GET /partner/app/app-1/waba/info"]);
    expect(await mk(() => json({ phone: "5511999990001" })).admin.number()).toBe("+5511999990001");
  });

  it("sem phone, com erro ou sem token: null", async () => {
    expect(await mk(() => json({ wabaInfo: {} })).admin.number()).toBeNull();
    expect(await mk(() => json({}, 500)).admin.number()).toBeNull();
    expect(await mk(() => json({}), { token: null }).admin.number()).toBeNull();
  });
});

describe("gupshupAdmin.disconnect", () => {
  it("remove a instância antiga, cancela a inscrição e marca desconectado; nunca chama deregister", async () => {
    const order: string[] = [];
    const legacy = {
      logout: vi.fn(async () => {
        order.push("logout");
        throw new Error("fora do ar");
      }),
      remove: vi.fn(async () => {
        order.push("remove");
      }),
    } as unknown as WhatsAppAdmin;
    const { admin, calls, markOff } = mk(() => (order.push("subscription"), json({ status: "success" })), { legacy });
    await admin.disconnect();
    expect(order).toEqual(["logout", "remove", "subscription"]);
    expect(calls).toEqual(["DELETE /partner/app/app-1/subscription"]);
    expect(calls.join()).not.toContain("deregister");
    expect(markOff).toHaveBeenCalledTimes(1);
  });

  it.each([401, 403, 404])("%i: não há o que cancelar, marca desconectado", async (status) => {
    const { admin, markOff } = mk(() => json({}, status));
    await admin.disconnect();
    expect(markOff).toHaveBeenCalledTimes(1);
  });

  it.each([[json({}, 500)], [json({ status: "error" })], [new Error("rede")]])(
    "falha deles (%#): lança e o salão segue conectado",
    async (res) => {
      const { admin, markOff } = mk(() => res);
      await expect(admin.disconnect()).rejects.toBeInstanceOf(WhatsAppAdminError);
      expect(markOff).not.toHaveBeenCalled();
    },
  );

  it("sem token: só marca desconectado", async () => {
    const { admin, calls, markOff } = mk(() => json({}), { token: null });
    await admin.disconnect();
    expect(calls).toEqual([]);
    expect(markOff).toHaveBeenCalledTimes(1);
  });
});
