import { proofFile } from "@/features/deposit-proofs/core";
import { noticeScope } from "@/features/push/recipients";
import { findMembership } from "@/lib/tenant";

const SAFE_TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/gif", "application/pdf"]);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "Ver comprovante": a imagem/PDF que a cliente mandou. Só para quem está logado no estabelecimento (RLS) e, se profissional, só dos atendimentos dela. */
export async function GET(_req: Request, ctx: RouteContext<"/api/deposit-proofs/[id]">) {
  const { id } = await ctx.params;
  const me = await findMembership();
  if (!me) return new Response(null, { status: 401 });
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const file = await proofFile(me.tenantId, id, noticeScope(me)).catch(() => null);
  if (!file) return new Response(null, { status: 404 });
  const mime = file.mime.split(";")[0].trim().toLowerCase();
  if (!SAFE_TYPES.has(mime)) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": mime,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
    },
  });
}
