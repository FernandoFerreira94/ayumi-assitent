import { supportHumanAlert } from "@/features/admin/alerts-text";
import { notifyOwner } from "@/features/admin/notify-owner";
import { handleBolha } from "@/features/bolha/handle";
import { anthropicBolha } from "@/features/bolha/reply";
import { dbBolhaStore } from "@/features/bolha/store";
import { ownerTicketAlert } from "@/features/chamados/texts";
import { dbOwnerDeps } from "@/features/comandos-dono/deps";
import { dbTicketPort } from "@/features/chamados/whatsapp";
import { parseUpsert } from "@/features/messaging/replies";
import { isValidWebhookToken } from "@/features/messaging/webhook-url";
import { dbSupportDeps } from "@/features/suporte-ia/store";
import { getSupportAgentEnabled } from "@/features/support/contact";
import { supportMessaging } from "@/features/support/messaging";
import { SUPPORT_INSTANCE } from "@/features/support/wa-instance";
import { errCode } from "@/lib/log";

const ask = anthropicBolha();

/** Pausa de 1 a 3 s antes de cada envio: ritmo de gente, para o número não parecer robô de disparo. */
const humanPause = () => new Promise<void>((r) => setTimeout(r, 1_000 + Math.random() * 2_000));

/**
 * Webhook do número de WhatsApp da própria Bubbly (Bolha). Só aceita a instância do suporte: os salões
 * seguem em /api/whatsapp/webhook e nunca chegam aqui.
 */
export async function POST(req: Request) {
  const token = new URL(req.url).searchParams.get("token");
  const body = (await req.json().catch(() => null)) as { instance?: unknown } | null;
  const instance = typeof body?.instance === "string" ? body.instance : null;
  if (instance !== SUPPORT_INSTANCE || !isValidWebhookToken(token, instance)) return new Response(null, { status: 401 });
  // A Bolha não é um salão: o `tenantId` da mensagem não é usado por `handleBolha`
  const msg = parseUpsert(body, "", { ownMedia: true });
  // Entrega/leitura, grupos e outros eventos: 200 para a Evolution não reenviar
  if (!msg) return Response.json({ ok: true, ignored: true });
  const port = supportMessaging();
  if (!port) return Response.json({ ok: false }, { status: 503 });
  try {
    // Chave ligada em Admin › Suporte; lida a cada mensagem para desligar na hora, sem deploy
    const support = (await getSupportAgentEnabled()) ? dbSupportDeps() : undefined;
    const store = dbBolhaStore();
    const globalCap = Number(process.env.BOLHA_DAILY_AI_CAP) || 2_000;
    const r = await handleBolha(msg, {
      store,
      port,
      ask,
      // Sem telefone nem texto: o tópico do ntfy é público; o dono vê a conversa em /admin/suporte
      notifyHuman: async (_phone, _text, reason) => {
        await notifyOwner(supportHumanAlert(reason), { tags: "speech_balloon", priority: "high" });
      },
      videos: {
        simples: process.env.BOLHA_VIDEO_SIMPLES_URL || undefined,
        agenda: process.env.BOLHA_VIDEO_AGENDA_URL || undefined,
        empresa: process.env.BOLHA_VIDEO_EMPRESA_URL || undefined,
      },
      limits: { perPhone: 30, global: globalCap },
      owner: dbOwnerDeps(store, globalCap),
      now: () => new Date(),
      pause: humanPause,
      support,
      tickets: dbTicketPort(),
      notifyTicket: async (number, what, reason) => {
        await notifyOwner(ownerTicketAlert(number, what, reason), { tags: "ticket", priority: "high" });
      },
    });
    return Response.json({ ok: true, handled: r.handled });
  } catch (e) {
    // 500 faz a Evolution tentar de novo; o id da mensagem impede gravar duas vezes
    console.error(JSON.stringify({ level: "error", msg: "bolha_webhook_failed", ...errCode(e) }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
