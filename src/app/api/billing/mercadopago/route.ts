import { createMercadoPagoBilling } from "@/features/billing/mercadopago-billing";
import { handleBillingWebhook } from "@/features/billing/webhook";
import { errCode } from "@/lib/log";

/** Avisos do Mercado Pago sobre as assinaturas da plataforma (preapproval e cobranças do ciclo). */
export async function POST(req: Request) {
  try {
    const r = await handleBillingWebhook(req, createMercadoPagoBilling());
    return Response.json({ ok: r.status === 200, result: r.result }, { status: r.status });
  } catch (e) {
    // 500 faz o Mercado Pago repetir (inclui o índice único do apply); aplicar de novo é idempotente
    console.error(JSON.stringify({ level: "error", msg: "billing_webhook_failed", ...errCode(e) }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
