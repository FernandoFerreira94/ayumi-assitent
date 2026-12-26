import { withTenant } from "@/db/client";
import { audioMessage, downloadAudio } from "@/features/messaging/audio";
import { findMembership } from "@/lib/tenant";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Áudio que a cliente mandou, para ouvir na conversa. Só para quem vê a conversa dela (RLS e recorte da profissional). */
export async function GET(_req: Request, ctx: RouteContext<"/api/conversas/audio/[id]">) {
  const { id } = await ctx.params;
  const me = await findMembership();
  if (!me) return new Response(null, { status: 401 });
  if (!UUID.test(id)) return new Response(null, { status: 404 });
  const externalId = await withTenant(me.tenantId, (tx) => audioMessage(tx, me, id)).catch(() => null);
  if (!externalId) return new Response(null, { status: 404 });
  // Achou a mensagem mas o WhatsApp não devolveu o som (desconectado, áudio antigo, sem resposta)
  const file = await downloadAudio(me.tenantId, externalId).catch(() => null);
  if (!file) return new Response(null, { status: 502 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      "Content-Type": file.mime,
      "Content-Disposition": "inline",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}
