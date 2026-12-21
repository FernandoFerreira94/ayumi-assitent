import { notifyAdmins } from "@/features/admin/alerts";
import { handleBolha } from "@/features/bolha/handle";
import { anthropicBolha } from "@/features/bolha/reply";
import { dbBolhaStore } from "@/features/bolha/store";
import { messagingForInstance } from "@/features/messaging/evolution";
import { parseUpsert } from "@/features/messaging/replies";
import { isValidWebhookToken } from "@/features/messaging/webhook-url";
import { pushFromEnv } from "@/features/push/webpush";
import { dbSupportDeps } from "@/features/suporte-ia/store";
import { getSupportAgentEnabled } from "@/features/support/contact";
import { errCode } from "@/lib/log";

const ask = anthropicBolha();

/** Pausa de 1 a 3 s antes de cada envio: ritmo de gente, para o número não parecer robô de disparo. */
const humanPause = () => new Promise<void>((r) => setTimeout(r, 1_000 + Math.random() * 2_000));

/**
 * Webhook do número de WhatsApp da própria Bubbly (Bolha). Só aceita a instância `BOLHA_INSTANCE`: os salões
 * seguem em /api/whatsapp/webhook e nunca chegam aqui.
 */
export async function POST(req: Request) {
  const bolha = process.env.BOLHA_INSTANCE;
  if (!bolha) return new Response(null, { status: 404 });
  const token = new URL(req.url).searchParams.get("token");
  const body = (await req.json().catch(() => null)) as { instance?: unknown } | null;
  const instance = typeof body?.instance === "string" ? body.instance : null;
  if (instance !== bolha || !isValidWebhookToken(token, instance)) return new Response(null, { status: 401 });
  // A Bolha não é um salão: o `tenantId` da mensagem não é usado por `handleBolha`
  const msg = parseUpsert(body, "");
  // Entrega/leitura, grupos e outros eventos: 200 para a Evolution não reenviar
  if (!msg) return Response.json({ ok: true, ignored: true });
  const port = messagingForInstance(bolha);
  if (!port) return Response.json({ ok: false }, { status: 503 });
  const push = pushFromEnv();
  try {
    // Chave ligada em Admin › Suporte; lida a cada mensagem para desligar na hora, sem deploy
    const support = (await getSupportAgentEnabled()) ? dbSupportDeps() : undefined;
    const r = await handleBolha(msg, {
      store: dbBolhaStore(),
      port,
      ask,
      // Sem telefone nem texto no push: quem abre vê a conversa na Evolution
      notifyHuman: async () => {
        if (push)
          await notifyAdmins(push, {
            title: "Bolha",
            body: "Alguém quer falar com uma pessoa no WhatsApp da Bubbly.",
            url: "/admin",
            tag: "bolha-human",
          });
      },
      videos: {
        simples: process.env.BOLHA_VIDEO_SIMPLES_URL || undefined,
        agenda: process.env.BOLHA_VIDEO_AGENDA_URL || undefined,
        empresa: process.env.BOLHA_VIDEO_EMPRESA_URL || undefined,
      },
      limits: { perPhone: 30, global: Number(process.env.BOLHA_DAILY_AI_CAP) || 2_000 },
      now: () => new Date(),
      pause: humanPause,
      support,
    });
    return Response.json({ ok: true, handled: r.handled });
  } catch (e) {
    // 500 faz a Evolution tentar de novo; o id da mensagem impede gravar duas vezes
    console.error(JSON.stringify({ level: "error", msg: "bolha_webhook_failed", ...errCode(e) }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
