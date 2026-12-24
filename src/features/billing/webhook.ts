import "server-only";
import { eq } from "drizzle-orm";
import { getDb } from "@/db/client";
import { billingEvents } from "@/db/schema";
import { errCode } from "@/lib/log";
import { verifyMpSignature } from "@/features/payments/signature";
import { applyAuthorizedPayment, applyPreapproval, settlePendingChange, type Applied, type PendingSettle } from "./apply";
import { billingEnabled } from "./flags";
import { notifyBillingPastDue } from "./notify";
import { MpApiError, type BillingGateway } from "./gateway";
import { applyPackPayment, type PackApplied } from "./pack-purchase";
import { billingCollectorId } from "./receiver";

type Env = Record<string, string | undefined>;
type Body = { type?: unknown; topic?: unknown; data?: { id?: unknown } };

/** Só letras, números e hífen: o id vira parte do caminho na API do MP. */
const MP_ID = /^[A-Za-z0-9-]{1,64}$/;

/** Efeitos depois do commit. Injetáveis: o push "cobrança recusada" (Task 8) entra aqui. */
export type BillingWebhookHooks = {
  notifyPastDue?: (tenantId: string) => Promise<void>;
};

/**
 * Aviso do Mercado Pago sobre assinaturas e pacotes de mensagens. Confere a assinatura, trata cada aviso uma vez e nunca confia
 * no corpo: o recurso é lido na API com o token da plataforma e só então aplicado.
 * Devolve o status HTTP (erro inesperado propaga: a rota responde 500 e o MP repete).
 */
export async function handleBillingWebhook(
  req: Request,
  gw: BillingGateway,
  env: Env = process.env,
  now = new Date(),
  hooks: BillingWebhookHooks = { notifyPastDue: notifyBillingPastDue },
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
  if (topic !== "subscription_preapproval" && topic !== "subscription_authorized_payment" && topic !== "payment") {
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

  const collector = await billingCollectorId(env);
  const wrongCollector = (got: string | undefined) => collector !== null && got !== collector;

  let applied: Applied | PackApplied;
  let tenantId: string | undefined;
  let cancelOldMpId: string | undefined;

  try {
  if (topic === "subscription_preapproval") {
    const mp = await gw.getPreapproval(mpId);
    if (wrongCollector(mp.collectorId)) {
      applied = "ignored";
    } else {
      ({ applied, tenantId, cancelOldMpId } = await applyPreapproval(db, mp, now));
    }
  } else if (topic === "payment") {
    // Pacote de mensagens; os pagamentos das assinaturas também chegam aqui e saem como `ignored`
    ({ applied } = await applyPackPayment(db, await gw.getPayment(mpId), collector));
  } else {
    const ap = await gw.getAuthorizedPayment(mpId);
    // A cobrança não traz o recebedor: com ele configurado, confere no preapproval a que pertence
    if (collector !== null && wrongCollector((await gw.getPreapproval(ap.preapprovalId)).collectorId)) {
      applied = "ignored";
    } else {
      let settle: PendingSettle | undefined;
      ({ applied, tenantId, settle } = await applyAuthorizedPayment(db, ap, ap.preapprovalId, now));
      // Antes de marcar o aviso como tratado: se o MP recusar o novo valor, o 500 faz o aviso voltar
      if (settle) await settlePendingChange(db, gw, settle, now);
    }
  }
  } catch (e) {
    // id que o MP não conhece: não adianta ele reenviar
    if (e instanceof MpApiError && e.status === 404) applied = "ignored";
    else throw e;
  }

  // Antes de marcar o aviso como tratado: se o cancelamento falhar, o 500 faz o MP reenviar e o apply devolve o id de novo
  if (cancelOldMpId) await cancelOldInMp(gw, cancelOldMpId);

  if (eventId) await db.update(billingEvents).set({ processedAt: now }).where(eq(billingEvents.id, eventId));

  if (applied === "past_due" && tenantId && hooks.notifyPastDue) {
    try {
      await hooks.notifyPastDue(tenantId);
    } catch (e) {
      console.error(JSON.stringify({ level: "error", msg: "billing_notify_past_due_failed", ...errCode(e) }));
    }
  }
  return { status: 200, result: applied };
}

/** Cancela a assinatura antiga no MP, a menos que ela já esteja cancelada lá (reenvios não repetem a chamada). */
async function cancelOldInMp(gw: BillingGateway, oldId: string): Promise<void> {
  try {
    if ((await gw.getPreapproval(oldId)).status === "cancelled") return;
  } catch (e) {
    if (e instanceof MpApiError && e.status === 404) return;
    throw e;
  }
  await gw.cancelPreapproval(oldId);
}
