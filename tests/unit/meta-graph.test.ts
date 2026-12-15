import { describe, expect, it, vi } from "vitest";
import { MetaGraphError, graphCall, graphNext } from "@/features/messaging/meta-graph";

const fail = (p: Parameters<typeof graphCall>[0], f: unknown) =>
  graphCall(p, f as never).then(
    () => {
      throw new Error("esperava erro");
    },
    (e: MetaGraphError) => e,
  );
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status }));

describe("graphCall", () => {
  it("monta a URL com versão e query, e manda o token só no cabeçalho", async () => {
    const f = reply(200, { ok: true });
    await graphCall({ graphVersion: "v23.0", token: "tok", method: "GET", path: "/1/x", query: { a: "b" } }, f);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://graph.facebook.com/v23.0/1/x?a=b");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok");
    expect(url).not.toContain("tok");
  });

  it("POST leva o corpo em JSON", async () => {
    const f = reply(200, {});
    await graphCall({ graphVersion: "v23.0", method: "POST", path: "/1/x", body: { n: 1 } }, f);
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1];
    expect(init.body).toBe('{"n":1}');
  });

  it("erro traz método, caminho, status e códigos, sem query nem corpo", async () => {
    const f = reply(400, { error: { code: 100, error_subcode: 2388024, message: "client_secret=SEGREDO" } });
    const err = await fail(
      { graphVersion: "v23.0", method: "GET", path: "/oauth/access_token", query: { client_secret: "SEGREDO", code: "C" } },
      f as never,
    );
    expect(err).toBeInstanceOf(MetaGraphError);
    expect(err).toMatchObject({ status: 400, code: 100, subcode: 2388024 });
    expect(err.message).toBe("GET /oauth/access_token 400 code=100 subcode=2388024");
    expect(err.message).not.toContain("SEGREDO");
  });

  it("query dentro do path também não vaza", async () => {
    const f = reply(500, {});
    const err = await fail({ graphVersion: "v23.0", method: "GET", path: "/1/x?client_secret=SEGREDO" }, f);
    expect(err.message).toBe("GET /1/x 500");
  });

  it("falha de rede vira MetaGraphError com status 0", async () => {
    const f = vi.fn(async () => {
      throw new Error("boom");
    });
    const err = await fail({ graphVersion: "v23.0", method: "GET", path: "/1/x" }, f);
    expect(err).toMatchObject({ status: 0, message: "GET /1/x network:fetch" });
  });
});

describe("graphNext", () => {
  const v = "v23.0";
  it("aceita a próxima página da Graph API e tira o access_token da query", () => {
    expect(graphNext("https://graph.facebook.com/v23.0/9/message_templates?after=QQ&limit=100&access_token=T", v)).toEqual({
      path: "/9/message_templates",
      query: { after: "QQ", limit: "100" },
    });
  });
  it.each([
    "https://evil.example/v23.0/9/message_templates",
    "https://graph.facebook.com.evil.example/v23.0/9/x",
    "http://graph.facebook.com/v23.0/9/x",
    "https://graph.facebook.com:8443/v23.0/9/x",
    "https://graph.facebook.com/v1.0/9/x",
    "nao e url",
  ])("recusa %s", (u) => {
    expect(graphNext(u, v)).toBeNull();
  });
});
