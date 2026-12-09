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
