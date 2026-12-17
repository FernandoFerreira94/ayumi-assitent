import { describe, expect, it } from "vitest";
import { decodePhoto, imageType } from "@/features/team/photo";

const url = (mime: string, bytes: number[]) => `data:${mime};base64,${Buffer.from(bytes).toString("base64")}`;
const WEBP = [...Buffer.from("RIFF"), 0, 0, 0, 0, ...Buffer.from("WEBPVP8 ")];

describe("decodePhoto", () => {
  it("aceita webp, jpeg e png pequenos e reconhece o tipo pelos bytes", () => {
    const res = decodePhoto(url("image/webp", WEBP));
    expect(res.ok && imageType(res.data)).toBe("image/webp");
    expect(decodePhoto(url("image/jpeg", [0xff, 0xd8, 0xff, 0xe0])).ok).toBe(true);
    expect(decodePhoto(url("image/png", [0x89, 0x50, 0x4e, 0x47, 1])).ok).toBe(true);
  });

  it("recusa svg, texto com tipo de imagem falso e acima de 200 KB", () => {
    const bad = { ok: false, code: "VALIDATION", field: "photo" };
    expect(decodePhoto(url("image/svg+xml", [...Buffer.from("<svg/>")]))).toEqual(bad);
    expect(decodePhoto(url("image/webp", [...Buffer.from("<html>")]))).toEqual(bad);
    expect(decodePhoto(url("image/jpeg", [0xff, 0xd8, 0xff, ...new Array(200_000).fill(0)]))).toEqual(bad);
    expect(decodePhoto("nada")).toEqual(bad);
  });
});
