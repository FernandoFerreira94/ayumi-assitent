/** Maior lado da foto enviada: o WhatsApp comprime de qualquer jeito e isso cabe folgado no limite do servidor. */
export const PHOTO_MAX_SIDE = 1280;
/** Meta de tamanho depois de reduzir (o servidor aceita até MAX_PHOTO_BYTES, em send.ts). */
const TARGET_BYTES = 1.5 * 1024 * 1024;

/** Novo lado maior respeitando a proporção; nunca amplia. */
export function fitSize(w: number, h: number, max = PHOTO_MAX_SIDE): { w: number; h: number } {
  const scale = Math.min(1, max / Math.max(w, h));
  return { w: Math.max(1, Math.round(w * scale)), h: Math.max(1, Math.round(h * scale)) };
}

/**
 * Reduz a foto escolhida (galeria ou câmera) para um JPEG leve. `null` quando o navegador não abre
 * o arquivo (ex.: HEIC fora do iPhone) ou quando não é imagem.
 */
export async function compressPhoto(file: File): Promise<Blob | null> {
  if (!file.type.startsWith("image/")) return null;
  let bmp: ImageBitmap;
  try {
    bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    return null;
  }
  const { w, h } = fitSize(bmp.width, bmp.height);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  // PNG transparente viraria preto no JPEG
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  for (const q of [0.82, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", q));
    if (blob && blob.size <= TARGET_BYTES) return blob;
  }
  return null;
}
