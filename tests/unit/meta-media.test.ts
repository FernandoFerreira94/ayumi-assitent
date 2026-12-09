// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { fetchMetaMedia, MAX_PROOF_BYTES } from "@/features/deposit-proofs/media";

const cfg = { graphVersion: "v99.0", accessToken: "token-falso" };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const bin = (n: number, status = 200) => new Response(new Uint8Array(n), { status });

describe("fetchMetaMedia", () => {
  it("busca a URL na Graph e baixa com Bearer", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ url: "https://lookaside.fbsbx.com/x", mime_type: "image/jpeg", file_size: 3 }))
      .mockResolvedValueOnce(bin(3));
    const r = await fetchMetaMedia(cfg, "MEDIA1", f as unknown as typeof fetch);
    expect(r?.mime).toBe("image/jpeg");
    expect(r?.data.length).toBe(3);
    expect(f.mock.calls[0][0]).toBe("https://graph.facebook.com/v99.0/MEDIA1");
    expect(f.mock.calls[0][1].headers.Authorization).toBe("Bearer token-falso");
    expect(f.mock.calls[1][0]).toBe("https://lookaside.fbsbx.com/x");
    expect(f.mock.calls[1][1].headers.Authorization).toBe("Bearer token-falso");
  });

  it("mídia acima de 8 MB: null (pelo file_size, sem baixar)", async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ url: "https://x/y", mime_type: "image/jpeg", file_size: MAX_PROOF_BYTES + 1 }));
    expect(await fetchMetaMedia(cfg, "M", f as unknown as typeof fetch)).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it("mídia acima de 8 MB sem file_size confiável: null pelo tamanho real", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ url: "https://x/y", mime_type: "image/jpeg" }))
      .mockResolvedValueOnce(bin(MAX_PROOF_BYTES + 1));
    expect(await fetchMetaMedia(cfg, "M", f as unknown as typeof fetch)).toBeNull();
  });

  it("falhas viram null: Graph 4xx, sem url, download 404, rede", async () => {
    const mk = (...r: unknown[]) => {
      const f = vi.fn();
      for (const x of r) {
        if (x instanceof Error) f.mockRejectedValueOnce(x);
        else f.mockResolvedValueOnce(x);
      }
      return f as unknown as typeof fetch;
    };
    expect(await fetchMetaMedia(cfg, "M", mk(json({}, 401)))).toBeNull();
    expect(await fetchMetaMedia(cfg, "M", mk(json({ mime_type: "image/png" })))).toBeNull();
    expect(await fetchMetaMedia(cfg, "M", mk(json({ url: "https://x/y" }), bin(1, 404)))).toBeNull();
    expect(await fetchMetaMedia(cfg, "M", mk(new Error("rede")))).toBeNull();
  });

  it("recusa URL que não é https (o Bearer não vai para http)", async () => {
    const f = vi.fn().mockResolvedValueOnce(json({ url: "http://x/y", mime_type: "image/png" }));
    expect(await fetchMetaMedia(cfg, "M", f as unknown as typeof fetch)).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });
});

describe("fetchMetaMedia: endurecimento do download", () => {
  const info = (url: string) => json({ url, mime_type: "image/jpeg" });
  const run = async (url: string) => {
    const f = vi.fn().mockResolvedValueOnce(info(url)).mockResolvedValueOnce(bin(3));
    const r = await fetchMetaMedia(cfg, "M", f as unknown as typeof fetch);
    return { r, f };
  };

  it.each([
    ["host estranho", "https://evil.example/x"],
    ["userinfo disfarçando o host", "https://lookaside.fbsbx.com@evil.com/x"],
    ["usuário e senha", "https://user:pass@lookaside.fbsbx.com/x"],
    ["http", "http://lookaside.fbsbx.com/x"],
    ["sufixo colado sem ponto", "https://evilfbsbx.com/x"],
    ["URL inválida", "https://"],
  ])("%s: null sem enviar o Bearer ao download", async (_n, url) => {
    const { r, f } = await run(url);
    expect(r).toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
  });

  it.each(["https://lookaside.fbsbx.com/x", "https://scontent.xx.fbcdn.net/x", "https://mmg.whatsapp.net/x", "https://fbsbx.com/x"])(
    "host da Meta %s é aceito",
    async (url) => {
      const { r, f } = await run(url);
      expect(r?.data.length).toBe(3);
      expect(f).toHaveBeenCalledTimes(2);
    },
  );

  it("download sem seguir redirecionamento (o Bearer não vai para outro host)", async () => {
    const { f } = await run("https://lookaside.fbsbx.com/x");
    expect(f.mock.calls[1][1].redirect).toBe("error");
  });

  it("redirecionamento rejeitado pelo fetch vira null", async () => {
    const f = vi.fn().mockResolvedValueOnce(info("https://lookaside.fbsbx.com/x")).mockRejectedValueOnce(new TypeError("redirect"));
    expect(await fetchMetaMedia(cfg, "M", f as unknown as typeof fetch)).toBeNull();
  });

  it("Content-Length acima do limite: null sem ler o corpo", async () => {
    const res = new Response(new Uint8Array(3), { status: 200, headers: { "content-length": String(MAX_PROOF_BYTES + 1) } });
    const arrayBuffer = vi.spyOn(res, "arrayBuffer");
    const f = vi.fn().mockResolvedValueOnce(info("https://lookaside.fbsbx.com/x")).mockResolvedValueOnce(res);
    expect(await fetchMetaMedia(cfg, "M", f as unknown as typeof fetch)).toBeNull();
    expect(arrayBuffer).not.toHaveBeenCalled();
  });

  it("corpo maior que o limite sem file_size nem Content-Length: aborta o stream no meio", async () => {
    const chunk = new Uint8Array(1024 * 1024);
    let pulled = 0;
    let cancelled = false;
    const body = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++;
        c.enqueue(chunk);
        if (pulled >= 100) c.close();
      },
      cancel() {
        cancelled = true;
      },
    });
    const f = vi.fn().mockResolvedValueOnce(info("https://lookaside.fbsbx.com/x")).mockResolvedValueOnce(new Response(body, { status: 200 }));
    expect(await fetchMetaMedia(cfg, "M", f as unknown as typeof fetch)).toBeNull();
    expect(cancelled).toBe(true);
    expect(pulled).toBeLessThan(20);
  });
});
