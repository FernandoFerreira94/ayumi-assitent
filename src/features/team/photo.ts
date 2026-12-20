import { fail, ok, type ActionResult } from "@/lib/errors";

/** Mesmo teto do CHECK da coluna `professionals.photo` (0143). */
export const MAX_PHOTO_BYTES = 200_000;

/** Tipo pela assinatura do arquivo (nunca pelo que o navegador declarou); null = não é foto aceita. */
export function imageType(b: Uint8Array): "image/webp" | "image/jpeg" | "image/png" | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...b.subarray(from, to));
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && ascii(1, 4) === "PNG") return "image/png";
  return null;
}

export function decodePhoto(dataUrl: string): ActionResult<Buffer> {
  const m = /^data:image\/(?:webp|jpeg|png);base64,([A-Za-z0-9+/]+={0,2})$/.exec(dataUrl);
  const bytes = m ? Buffer.from(m[1]!, "base64") : null;
  if (!bytes || bytes.length > MAX_PHOTO_BYTES || !imageType(bytes)) return fail("VALIDATION", "photo");
  return ok(bytes);
}

/** Endereço da foto; muda quando a foto muda (o navegador guarda a resposta por um dia). */
export const photoUrl = (id: string, updatedAt: Date | null) =>
  updatedAt ? `/api/equipe/foto/${id}?v=${updatedAt.getTime()}` : null;
