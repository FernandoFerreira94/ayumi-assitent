import { handleInbound } from "@/features/messaging/inbound";
import { classifyReply, extractDatePref } from "@/features/messaging/classify";
import { fetchMedia } from "@/features/deposit-proofs/media";
import { readProof } from "@/features/deposit-proofs/read";
import { loadWaTenant, messagingForTenant } from "@/features/messaging/provider";
import { applyDeliveries } from "@/features/messaging/delivery";
import { authGupshup, gsIdOf, idPairs, saveIdPairs, wabaIdOf } from "@/features/messaging/gupshup-webhook";
import { parseMetaWebhook } from "@/features/messaging/meta-webhook";
import { applyMetaEvents, parseMetaEvents } from "@/features/messaging/meta-events";
import { pushFromEnv } from "@/features/push/webpush";
import { getDb } from "@/db/client";
import { errCode } from "@/lib/log";

const ignored = () => Response.json({ ok: true, ignored: true });

/**
 * Eventos da Gupshup (formato v3, o mesmo da Cloud API). Quem identifica o salão são os cabeçalhos com o segredo dele,
 * conferidos antes de o corpo ser lido. Nunca loga corpo, telefone, token ou segredo.
 */
export async function POST(req: Request) {
  // Chave geral desligada: responde 200 para a Gupshup não reenviar, e não toca em nada
  if (process.env.WHATSAPP_GUPSHUP_ENABLED !== "1") return ignored();
  try {
    const salon = await authGupshup(req.headers);
    if (!salon) return new Response(null, { status: 401 });
    const { tenantId } = salon;
    let body: unknown;
    try {
      body = JSON.parse(await req.text());
    } catch {
      return ignored();
    }
    const appId = (body as { gs_app_id?: unknown } | null)?.gs_app_id;
    if (appId != null && appId !== salon.appId) return new Response(null, { status: 401 });

    await saveIdPairs(tenantId, idPairs(body));
    const { inbound, deliveries } = await parseMetaWebhook(body, async () => tenantId);
    // Salão que saiu da Gupshup não trata o que chega (responderia por outro número); as entregas seguem valendo
    const received = salon.provider === "gupshup" ? inbound : [];
    // A citação vem com o wamid; a mensagem citada foi gravada com o gs_id
    for (const msg of received)
      if (msg.quotedId) msg.quotedId = (await gsIdOf(tenantId, msg.quotedId)) ?? msg.quotedId;

    const events = parseMetaEvents(body);
    if (events.length) {
      const wabaId = await wabaIdOf(tenantId);
      await applyMetaEvents(events.filter((e) => e.wabaId === wabaId), pushFromEnv(), "gupshup");
    }
    if (deliveries.length) await applyDeliveries(deliveries);
    let handled = 0;
    for (const msg of received) {
      const r = await handleInbound(msg, {
        portFor: async (id) => {
          const t = await loadWaTenant(getDb(), id);
          return t ? messagingForTenant(t) : null;
        },
        push: pushFromEnv(),
        classify: classifyReply,
        extractDate: extractDatePref,
        proofs: { fetchMedia, read: readProof },
      });
      if (r.handled) handled++;
    }
    return Response.json({ ok: true, handled });
  } catch (e) {
    // 500 faz a Gupshup tentar de novo; o id da mensagem impede gravar duas vezes
    console.error(JSON.stringify({ level: "error", msg: "whatsapp_gupshup_webhook_failed", ...errCode(e) }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
