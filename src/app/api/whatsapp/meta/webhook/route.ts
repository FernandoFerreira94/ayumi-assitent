import { handleInbound } from "@/features/messaging/inbound";
import { classifyReply, extractDatePref } from "@/features/messaging/classify";
import { fetchMedia } from "@/features/deposit-proofs/media";
import { readProof } from "@/features/deposit-proofs/read";
import { loadWaTenant, messagingForTenant, tenantIdByPhoneNumberId } from "@/features/messaging/provider";
import { applyDeliveries } from "@/features/messaging/delivery";
import { parseMetaWebhook, verifyMetaSignature } from "@/features/messaging/meta-webhook";
import { applyMetaEvents, parseMetaEvents } from "@/features/messaging/meta-events";
import { pushFromEnv } from "@/features/push/webpush";
import { getDb } from "@/db/client";
import { errCode } from "@/lib/log";
import { timingSafeEqual } from "node:crypto";

const same = (a: string, b: string) => {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
};

/** Verificação do webhook ao cadastrá-lo no painel da Meta: devolve o `hub.challenge` se o token for o nosso. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const expected = process.env.META_WEBHOOK_VERIFY_TOKEN;
  const given = q.get("hub.verify_token");
  if (!expected || !given || q.get("hub.mode") !== "subscribe" || !same(given, expected))
    return new Response(null, { status: 403 });
  return new Response(q.get("hub.challenge") ?? "", { status: 200 });
}

/**
 * Eventos da WhatsApp Cloud API (mensagens recebidas e situação das enviadas). A assinatura é conferida sobre o corpo
 * bruto antes de qualquer parse ou consulta ao banco. Nunca loga corpo, token ou segredo.
 */
export async function POST(req: Request) {
  // Bytes brutos: a assinatura é sobre eles, não sobre o texto decodificado
  const raw = Buffer.from(await req.arrayBuffer());
  const secret = process.env.META_APP_SECRET;
  // Sem segredo configurado não há como autenticar: não processa
  if (!secret) return new Response(null, { status: 503 });
  if (!verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), secret)) return new Response(null, { status: 401 });
  // Chave geral desligada: responde 200 para a Meta não reenviar, e não toca em nada
  if (process.env.WHATSAPP_META_ENABLED !== "1") return Response.json({ ok: true, ignored: true });
  let body: unknown;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    return Response.json({ ok: true, ignored: true });
  }
  try {
    // phone_number_id sem salão Meta (desconectado, apagado): ignorado, 200 sem reenvio
    const { inbound, deliveries } = await parseMetaWebhook(body, tenantIdByPhoneNumberId);
    await applyMetaEvents(parseMetaEvents(body), pushFromEnv());
    if (deliveries.length) await applyDeliveries(deliveries);
    let handled = 0;
    for (const msg of inbound) {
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
    // 500 faz a Meta tentar de novo; o id da mensagem impede gravar duas vezes
    console.error(JSON.stringify({ level: "error", msg: "whatsapp_meta_webhook_failed", ...errCode(e) }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
