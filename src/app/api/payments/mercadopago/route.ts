import { createMercadoPago } from "@/features/payments/mercadopago";
import { handleMpWebhook } from "@/features/payments/webhook";
import { errCode } from "@/lib/log";

/** Avisos do Mercado Pago (pagamentos e desvinculação de conta). Configurado no painel do app Bubbly. */
export async function POST(req: Request) {
  try {
    const r = await handleMpWebhook(req, createMercadoPago());
    return Response.json({ ok: r.status === 200, result: r.result }, { status: r.status });
  } catch (e) {
    // 500 faz o Mercado Pago repetir; o lançamento tem chave única, então repetir não duplica
    console.error(JSON.stringify({ level: "error", msg: "mp_webhook_failed", ...errCode(e) }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
