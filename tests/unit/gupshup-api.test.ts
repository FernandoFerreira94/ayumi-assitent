// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { gupshupCall, GupshupError } from "@/features/messaging/gupshup-api";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const fake = (res: Response) => vi.fn().mockResolvedValue(res);
const as = (f: ReturnType<typeof vi.fn>) => f as unknown as typeof fetch;
const failure = (p: Promise<unknown>) =>
  p.then(
    () => Promise.reject(new Error("esperava erro")),
    (e: GupshupError) => e,
  );

describe("gupshupCall", () => {
  it("form vai como x-www-form-urlencoded, host fixo, token só no cabeçalho", async () => {
    const f = fake(json({ status: "success" }));
    const res = await gupshupCall(
      { method: "POST", path: "/partner/app/a1/token", token: "Bearer segredo", form: { name: "n", expiry: "1" } },
      as(f),
    );
    expect(res).toEqual({ status: "success" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://partner.gupshup.io/partner/app/a1/token");
    expect(init.headers).toEqual({ Authorization: "Bearer segredo", "Content-Type": "application/x-www-form-urlencoded" });
    expect(init.body).toBe("name=n&expiry=1");
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it("não segue redirecionamento: um 307/308 reenviaria telefone e texto a outro host", async () => {
    const f = fake(json({}));
    await gupshupCall({ method: "POST", path: "/x", token: "t", json: { to: "1" } }, as(f));
    expect(f.mock.calls[0][1].redirect).toBe("error");
  });

  it("json e query; sem corpo não há Content-Type", async () => {
    const a = fake(json({}));
    await gupshupCall({ method: "PUT", path: "/x", token: "t", json: { a: 1 } }, as(a));
    expect(a.mock.calls[0][1].headers["Content-Type"]).toBe("application/json");
    expect(a.mock.calls[0][1].body).toBe('{"a":1}');
    const b = fake(json({}));
    await gupshupCall({ method: "GET", path: "/x", token: "t", query: { q: "v w" } }, as(b));
    expect(b.mock.calls[0][0]).toBe("https://partner.gupshup.io/x?q=v+w");
    expect(b.mock.calls[0][1].headers).toEqual({ Authorization: "t" });
    expect(b.mock.calls[0][1].body).toBeUndefined();
  });

  it("multipart vai como veio: o fetch põe o boundary", async () => {
    const f = fake(json({}));
    const form = new FormData();
    await gupshupCall({ method: "POST", path: "/x", token: "t", multipart: form }, as(f));
    expect(f.mock.calls[0][1].body).toBe(form);
    expect(f.mock.calls[0][1].headers).toEqual({ Authorization: "t" });
  });

  it("erro 400: mensagem só com método, caminho e códigos", async () => {
    const f = fake(json({ status: "error", message: "Invalid App Details +5511999990001 segredo" }, 400));
    const e = await failure(gupshupCall({ method: "POST", path: "/x?tel=5511999990001", token: "segredo" }, as(f)));
    expect(e).toBeInstanceOf(GupshupError);
    expect(e.status).toBe(400);
    expect(e.message).toBe("POST /x 400");
    expect(JSON.stringify([e.message, e.stack, e])).not.toMatch(/999990001|segredo/);
  });

  it("guarda o código numérico, no formato deles ou no da Meta", async () => {
    for (const body of [{ code: 1003 }, { error: { code: 1003 } }]) {
      const e = await failure(gupshupCall({ method: "GET", path: "/x", token: "t" }, as(fake(json(body, 400)))));
      expect(e.code).toBe(1003);
      expect(e.message).toBe("GET /x 400 code=1003");
    }
  });

  it("tempo esgotado e rede: status 0, sem a mensagem original", async () => {
    const timeout = vi.fn().mockRejectedValue(Object.assign(new Error("segredo"), { name: "TimeoutError" }));
    const e = await failure(gupshupCall({ method: "GET", path: "/x", token: "segredo" }, as(timeout)));
    expect(e).toMatchObject({ status: 0, message: "GET /x network:timeout" });
    const net = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
    const e2 = await failure(gupshupCall({ method: "GET", path: "/x", token: "t" }, as(net)));
    expect(e2).toMatchObject({ status: 0, message: "GET /x network:fetch" });
  });

  it("2xx sem corpo legível devolve null", async () => {
    const f = fake(new Response("ok", { status: 200 }));
    expect(await gupshupCall({ method: "GET", path: "/x", token: "t" }, as(f))).toBeNull();
  });

  it("query escrita no caminho segue na URL e fica fora da mensagem de erro", async () => {
    const f = fake(json({}, 400));
    const e = await failure(gupshupCall({ method: "GET", path: "/x?tel=1", token: "t", query: { q: "2" } }, as(f)));
    expect(f.mock.calls[0][0]).toBe("https://partner.gupshup.io/x?tel=1&q=2");
    expect(e.message).toBe("GET /x 400");
  });

  it('2xx com status "error" é erro, com o código (número ou texto) e sem o texto deles', async () => {
    for (const code of [1003, "1003"]) {
      const f = fake(json({ status: "error", code, message: "+5511999990001" }));
      const e = await failure(gupshupCall({ method: "POST", path: "/x", token: "t" }, as(f)));
      expect(e).toBeInstanceOf(GupshupError);
      expect(e).toMatchObject({ status: 200, code: 1003, message: "POST /x 200 code=1003", walletLow: false });
    }
  });

  it("saldo da carteira vira só um sim ou não", async () => {
    const f = fake(json({ status: "error", message: "Wallet Balance Low for +5511999990001" }, 400));
    const e = await failure(gupshupCall({ method: "POST", path: "/x", token: "t" }, as(f)));
    expect(e.walletLow).toBe(true);
    expect(JSON.stringify([e.message, e.stack, e])).not.toMatch(/999990001|Balance/);
  });
});
