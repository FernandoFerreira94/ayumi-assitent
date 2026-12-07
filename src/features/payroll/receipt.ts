// Comprovante do pagamento da equipe: o servidor não confia no tipo que o navegador diz, confere os bytes.
import { fail, ok, type ActionResult } from "@/lib/errors";

export const RECEIPT_MAX_BYTES = 2 * 1024 * 1024;
export type ReceiptMime = "image/jpeg" | "image/png" | "image/webp";

const startsWith = (b: Uint8Array, sig: number[], at = 0) => sig.every((v, i) => b[at + i] === v);

/** Formato real pelos primeiros bytes: JPEG, PNG ou WebP. Qualquer outro (PDF, HEIC, texto) = null. */
export function sniffImage(b: Uint8Array): ReceiptMime | null {
  if (startsWith(b, [0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(b, [0x52, 0x49, 0x46, 0x46]) && startsWith(b, [0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/** Tipo declarado precisa bater com o dos bytes, e o tamanho vale o dos bytes (não o que o navegador informou). */
export function validateReceipt(declaredType: string, bytes: Uint8Array): ActionResult<{ mime: ReceiptMime }> {
  const mime = sniffImage(bytes);
  if (!mime || bytes.length === 0 || bytes.length > RECEIPT_MAX_BYTES) return fail("RECEIPT_INVALID", "receipt");
  if (declaredType.split(";")[0]!.trim().toLowerCase() !== mime) return fail("RECEIPT_INVALID", "receipt");
  return ok({ mime });
}
