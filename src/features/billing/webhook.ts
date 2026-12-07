import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { billingEvents } from "@/db/schema";
import { errCode } from "@/lib/log";
import { verifyMpSignature } from "@/features/payments/signature";
import { applyAuthorizedPayment, applyPreapproval, type Applied } from "./apply";
import { billingEnabled } from "./flags";
import type { BillingGateway } from "./gateway";

type Env = Record<string, string | undefined>;
type Body = { type?: unknown; topic?: unknown; data?: { id?: unknown } };

/** Só letras, números e hífen: o id vira parte do caminho na API do MP. */
const MP_ID = /^[A-Za-z0-9-]{1,64}$/;

/** Efeitos depois do commit. Injetáveis: o push "cobrança recusada" (Task 8) entra aqui. */
export type BillingWebhookHooks = {
  notifyPastDue?: (tenantId: string) => Promise<void>;
};

/**
 * Aviso do Mercado Pago sobre assinaturas. Confere a assinatura, trata cada aviso uma vez e nunca confia
 * no corpo: o preapproval/cobrança é lido na API com o token da plataforma e só então aplicado.
 * Devolve o status HTTP (erro inesperado propaga: a rota responde 500 e o MP repete).
 */
export async function handleBillingWebhook(
  req: Request,
  gw: BillingGateway,
  env: Env = process.env,
  now = new Date(),
  hooks: BillingWebhookHooks = {},
): Promise<{ status: number; result?: string }> {
  const q = new URL(req.url).searchParams;
  const body = ((await req.json().catch(() => null)) ?? {}) as Body;
  const bodyId = body.data?.id != null ? String(body.data.id) : null;
  const dataId = q.get("data.id") ?? bodyId;
  const ok = verifyMpSignature({
    xSignature: req.headers.get("x-signature"),
    xRequestId: req.headers.get("x-request-id"),
    dataId,
    secret: env.MP_BILLING_WEBHOOK_SECRET ?? "",
    now,
  });
  if (!ok) return { status: 401 };
  if (!billingEnabled(env)) return { status: 200, result: "disabled" };

  const topic = String(body.type ?? body.topic ?? q.get("type") ?? q.get("topic") ?? "");
  if (topic !== "subscription_preapproval" && topic !== "subscription_authorized_payment") {
    return { status: 200, result: "ignored" };
  }
  // O id na URL pode vir em minúsculas (é o que entra na assinatura); a API quer o id original do corpo
  const mpId = bodyId ?? dataId;
  if (!mpId || !MP_ID.test(mpId)) return { status: 200, result: "ignored" };

  const db = getDb();
  // Mesmo aviso reenviado (mesmo x-request-id) já tratado: só responde. Sem o cabeçalho, trata de novo:
  // aplicar é idempotente (pagamento com chave única, estado decidido pelo que a API devolve).
  const requestId = req.headers.get("x-request-id");
  const eventId = requestId ? `billing:${topic}:${requestId}`.slice(0, 200) : null;
  if (eventId) {
    const [seen] = await db.select().from(billingEvents).where(eq(billingEvents.id, eventId));
    if (seen?.processedAt) return { status: 200, result: "duplicate" };
    if (!seen) await db.insert(billingEvents).values({ id: eventId, receivedAt: now }).onConflictDoNothing();
  }

  const collector = env.MP_BILLING_COLLECTOR_ID?.trim() || null;
  const wrongCollector = (got: string | undefined) => collector !== null && got !== collector;

  let applied: Applied;
  let tenantId: string | undefined;
  let cancelOldMpId: string | undefined;

  if (topic === "subscription_preapproval") {
    const mp = await gw.getPreapproval(mpId);
    if (wrongCollector(mp.collectorId)) {
      applied = "ignored";
    } else {
      ({ applied, tenantId, cancelOldMpId } = await applyPreapproval(db, mp, now));
    }
  } else {
    const ap = await gw.getAuthorizedPayment(mpId);
    // A cobrança não traz o recebedor: com ele configurado, confere no preapproval a que pertence
    if (collector !== null && wrongCollector((await gw.getPreapproval(ap.preapprovalId)).collectorId)) {
      applied = "ignored";
    } else {
      ({ applied, tenantId } = await applyAuthorizedPayment(db, ap, ap.preapprovalId, now));
    }
  }

  if (eventId) await db.update(billingEvents).set({ processedAt: now }).where(eq(billingEvents.id, eventId));

  // Depois do commit e do registro do aviso: falha aqui não desfaz o que já foi aplicado
  if (cancelOldMpId) {
    try {
      await gw.cancelPreapproval(cancelOldMpId);
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "billing_cancel_old_failed", ...errCode(e) }));
    }
  }
  if (applied === "past_due" && tenantId && hooks.notifyPastDue) {
    try {
      await hooks.notifyPastDue(tenantId);
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "billing_notify_past_due_failed", ...errCode(e) }));
    }
  }
  return { status: 200, result: applied };
}
