import { afterEach, describe, expect, it, vi } from "vitest";
import { shrinkImage } from "@/features/payroll/receipt-image";
import { validateReceipt, RECEIPT_MAX_BYTES } from "@/features/payroll/receipt";

const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const WEBP = [0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50];
const bytes = (head: number[], size = 64) => Uint8Array.from({ length: size }, (_, i) => head[i] ?? 0);

describe("shrinkImage", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("4000x3000 vira 1600x1200 em JPEG qualidade 0.8", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 4000, height: 3000, close: vi.fn() })));
    const out = new Blob(["x"], { type: "image/jpeg" });
    const toBlob = vi.fn((cb: BlobCallback) => cb(out));
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob };
    vi.spyOn(document, "createElement").mockReturnValueOnce(canvas as never);
    const result = await shrinkImage(new File(["a"], "a.jpg", { type: "image/jpeg" }));
    expect(result).toBe(out);
    expect([canvas.width, canvas.height]).toEqual([1600, 1200]);
    expect(toBlob).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.8);
  });

  it("imagem pequena não é ampliada", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 800, height: 600 })));
    const canvas = { width: 0, height: 0, getContext: () => ({ drawImage: vi.fn() }), toBlob: (cb: BlobCallback) => cb(new Blob(["x"])) };
    vi.spyOn(document, "createElement").mockReturnValueOnce(canvas as never);
    await shrinkImage(new File(["a"], "a.png", { type: "image/png" }));
    expect([canvas.width, canvas.height]).toEqual([800, 600]);
  });

  it("navegador que não decodifica (HEIC) devolve o próprio arquivo", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn(async () => Promise.reject(new Error("não decodifica"))));
    const file = new File(["a"], "a.heic", { type: "image/heic" });
    expect(await shrinkImage(file)).toBe(file);
  });
});

describe("validateReceipt (servidor confere os bytes, não o tipo declarado)", () => {
  it("aceita jpeg, png e webp reais", () => {
    expect(validateReceipt("image/jpeg", bytes(JPEG))).toEqual({ ok: true, data: { mime: "image/jpeg" } });
    expect(validateReceipt("image/png", bytes(PNG))).toMatchObject({ ok: true });
    expect(validateReceipt("image/webp", bytes(WEBP))).toMatchObject({ ok: true });
  });

  it("recusa tipo declarado que não bate com os bytes e formatos de fora", () => {
    expect(validateReceipt("image/png", bytes(JPEG))).toMatchObject({ ok: false, code: "RECEIPT_INVALID" });
    expect(validateReceipt("image/jpeg", new TextEncoder().encode("<script>alert(1)</script>"))).toMatchObject({ ok: false });
    expect(validateReceipt("application/pdf", new TextEncoder().encode("%PDF-1.7"))).toMatchObject({ ok: false });
    expect(validateReceipt("image/jpeg", new Uint8Array(0))).toMatchObject({ ok: false });
    // RIFF que não é WebP (ex.: WAV)
    expect(validateReceipt("image/webp", bytes([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45]))).toMatchObject({ ok: false });
  });

  it("limite de 2 MiB pelos bytes", () => {
    expect(validateReceipt("image/jpeg", bytes(JPEG, RECEIPT_MAX_BYTES))).toMatchObject({ ok: true });
    expect(validateReceipt("image/jpeg", bytes(JPEG, RECEIPT_MAX_BYTES + 1))).toMatchObject({ ok: false, code: "RECEIPT_INVALID" });
  });
});
