import { handleInbound } from "@/features/messaging/inbound";
import { parseUpsert } from "@/features/messaging/replies";
import { classifyReply, extractDatePref } from "@/features/messaging/classify";
import { fetchMedia } from "@/features/deposit-proofs/media";
import { readProof } from "@/features/deposit-proofs/read";
import { loadWaTenant, messagingForTenant, tenantIdByInstance } from "@/features/messaging/provider";
import { isValidWebhookToken } from "@/features/messaging/webhook-url";
import { applyDeliveries, parseDeliveryUpdate } from "@/features/messaging/delivery";
import { pushFromEnv } from "@/features/push/webpush";
import { getDb } from "@/db/client";
import { errCode } from "@/lib/log";

/**
 * Eventos da Evolution, configurados por instância ao conectar o WhatsApp: mensagens novas (MESSAGES_UPSERT) e a
 * situação das que enviamos (MESSAGES_UPDATE: recebida pelo WhatsApp, entregue, lida).
 */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  const body = (await req.json().catch(() => null)) as { instance?: unknown } | null;
  const instance = typeof body?.instance === "string" ? body.instance : null;
  // O token precisa ser o da instância que diz ter mandado (um salão não forja mensagem de outro)
  if (!instance || !isValidWebhookToken(token, instance)) return new Response(null, { status: 401 });
  // Instância sem salão (apagada, nunca ligada): 200 para a Evolution não reenviar
  const tenantId = await tenantIdByInstance(instance);
  if (!tenantId) return Response.json({ ok: true, ignored: true });
  const updates = parseDeliveryUpdate(body, tenantId);
  if (updates) {
    try {
      const saved = await applyDeliveries(updates);
      return Response.json({ ok: true, saved });
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "whatsapp_delivery_failed", ...errCode(e) }));
      return Response.json({ ok: false }, { status: 500 });
    }
  }
  const msg = parseUpsert(body, tenantId);
  // Outros eventos, grupos, mídia: responde 200 para a Evolution não ficar reenviando
  if (!msg) return Response.json({ ok: true, ignored: true });
  try {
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
    // Sem ids na resposta: só se foi tratada (útil para conferir no log da Evolution)
    return Response.json({ ok: true, handled: r.handled });
  } catch (e) {
    // 500 faz a Evolution tentar de novo; o id da mensagem impede gravar duas vezes
    console.error(JSON.stringify({ level: "error", msg: "whatsapp_webhook_failed", ...errCode(e) }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
