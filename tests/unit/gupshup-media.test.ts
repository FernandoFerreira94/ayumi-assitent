// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { fetchGupshupMedia, MAX_PROOF_BYTES } from "@/features/deposit-proofs/media";

const cfg = { appId: "app-1", token: "token-falso" };
const URL_OK = "https://filemanager.gupshup.io/wa/app-1/wa/media/x?download=false";
const bin = (n: number, type = "image/jpeg", status = 200) =>
  new Response(new Uint8Array(n), { status, headers: { "content-type": type } });
const run = async (ref: string, res: Response | Error = bin(3)) => {
  const f = vi.fn<(input: string, init: RequestInit) => Promise<Response>>();
  if (res instanceof Error) f.mockRejectedValue(res);
  else f.mockResolvedValue(res);
  return { r: await fetchGupshupMedia(cfg, ref, f as unknown as typeof fetch), f };
};

describe("fetchGupshupMedia por endereço", () => {
  it("baixa sem token e sem seguir redirecionamento", async () => {
    const { r, f } = await run(URL_OK);
    expect(r).toEqual({ mime: "image/jpeg", data: Buffer.alloc(3) });
    expect(f.mock.calls[0][0]).toBe(URL_OK);
    expect(new Headers(f.mock.calls[0][1].headers).has("Authorization")).toBe(false);
    expect(f.mock.calls[0][1].redirect).toBe("error");
  });

  it.each([
    ["http", "http://filemanager.gupshup.io/x"],
    ["sufixo estranho", "https://filemanager.gupshup.io.evil.com/x"],
    ["subdomínio", "https://a.filemanager.gupshup.io/x"],
    ["usuário", "https://user@filemanager.gupshup.io/x"],
    ["usuário e senha", "https://user:pass@filemanager.gupshup.io/x"],
    ["host no userinfo", "https://filemanager.gupshup.io@evil.com/x"],
    ["URL inválida", "https://"],
  ])("%s: null sem chamar a rede", async (_, ref) => {
    const { r, f } = await run(ref);
    expect(r).toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it.each([
    ["redirecionamento recusado pelo fetch", new TypeError("unexpected redirect")],
    ["404", bin(3, "image/jpeg", 404)],
    ["corpo vazio", bin(0)],
    ["8 MB + 1", bin(MAX_PROOF_BYTES + 1)],
  ])("%s: null", async (_, res) => {
    expect((await run(URL_OK, res)).r).toBeNull();
  });

  it("Content-Length acima do limite: null sem ler o corpo", async () => {
    const res = new Response(new Uint8Array(3), { headers: { "content-length": String(MAX_PROOF_BYTES + 1) } });
    const getReader = vi.spyOn(res.body!, "getReader");
    expect((await run(URL_OK, res)).r).toBeNull();
    expect(getReader).not.toHaveBeenCalled();
  });

  it("corpo sem fim: cancela o download ao passar do limite", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let pulled = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        c.enqueue(chunk);
        if (++pulled >= 100) c.close();
      },
      cancel,
    });
    expect((await run(URL_OK, new Response(body))).r).toBeNull();
    expect(cancel).toHaveBeenCalled();
    expect(pulled).toBeLessThan(20);
  });
});

describe("fetchGupshupMedia por id", () => {
  it("pede à Partner API com o token puro no cabeçalho", async () => {
    const { r, f } = await run("media/1", bin(3, "application/pdf; charset=binary"));
    expect(r?.mime).toBe("application/pdf");
    expect(f.mock.calls[0][0]).toBe("https://partner.gupshup.io/partner/app/app-1/media/media%2F1");
    expect(new Headers(f.mock.calls[0][1].headers).get("Authorization")).toBe("token-falso");
    expect(f.mock.calls[0][1].redirect).toBe("error");
  });

  it("recusado pela Gupshup: null", async () => {
    expect((await run("media-1", bin(3, "application/json", 401))).r).toBeNull();
  });
});
