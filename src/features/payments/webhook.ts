import "server-only";
import { eq, sql } from "drizzle-orm";
import { getDb, withTenant } from "@/db/client";
import { paymentAccounts, paymentEvents } from "@/db/schema";
import { activeAccount, disconnect, mpEnabled } from "./accounts";
import { applyProviderPayment } from "./charges";
import { notifyOwnerOutcome, sendDepositNoticesNow, type Outcome } from "./notify";
import type { PaymentGateway } from "./gateway";
import { verifyMpSignature } from "./signature";

type Body = { type?: unknown; topic?: unknown; action?: unknown; user_id?: unknown; data?: { id?: unknown } };

/**
 * Aviso do Mercado Pago. Confere a assinatura, trata cada aviso uma vez e nunca confia no corpo: o pagamento é
 * lido na API com o token do estabelecimento dono da conta. Devolve o status HTTP (500 = o Mercado Pago repete).
 */
export async function handleMpWebhook(
  req: Request,
  gw: PaymentGateway,
  env: Record<string, string | undefined> = process.env,
  now = new Date(),
): Promise<{ status: number; result?: string }> {
  const q = new URL(req.url).searchParams;
  const body = ((await req.json().catch(() => null)) ?? {}) as Body;
  const dataId = q.get("data.id") ?? (body.data?.id != null ? String(body.data.id) : null);
  const ok = verifyMpSignature({
    xSignature: req.headers.get("x-signature"),
    xRequestId: req.headers.get("x-request-id"),
    dataId,
    secret: env.MP_WEBHOOK_SECRET ?? "",
    now,
  });
  if (!ok) return { status: 401 };
  if (!mpEnabled(env)) return { status: 200, result: "disabled" };

  const type = String(body.type ?? body.topic ?? q.get("type") ?? q.get("topic") ?? "");
  const userId = body.user_id != null ? String(body.user_id) : null;
  if (!userId || !/^\d{1,30}$/.test(userId)) return { status: 200, result: "no_user" };

  const db = getDb();
  const [acc] = await db
    .select({ tenantId: paymentAccounts.tenantId })
    .from(paymentAccounts)
    .where(eq(paymentAccounts.mpUserId, userId));
  if (!acc) return { status: 200, result: "unknown_account" };

  if (type === "mp-connect") {
    if (String(body.action ?? "").includes("deauthorized")) {
      await withTenant(acc.tenantId, (tx) => disconnect(tx, acc.tenantId));
      return { status: 200, result: "disconnected" };
    }
    return { status: 200, result: "ignored" };
  }
  // API de Orders: o aviso que conta é o da order. O "payment" (legado) da mesma compra só é respondido
  if (type !== "order" || !dataId) return { status: 200, result: "ignored" };
  // O id na URL vem em minúsculas (é o que entra na assinatura); a API só acha a order com o id original do corpo
  const orderId = body.data?.id != null ? String(body.data.id) : dataId;

  // Mesmo aviso reenviado (mesmo x-request-id) já tratado: só responde. Sem o cabeçalho, trata de novo: aplicar o
  // pagamento é idempotente (lançamento com chave única), então repetir nunca duplica.
  const requestId = req.headers.get("x-request-id");
  const eventId = requestId ? `mp:${requestId}`.slice(0, 200) : null;
  if (eventId) {
    const [seen] = await db.select().from(paymentEvents).where(eq(paymentEvents.id, eventId));
    if (seen?.processedAt) return { status: 200, result: "duplicate" };
    if (!seen) await db.insert(paymentEvents).values({ id: eventId, receivedAt: now }).onConflictDoNothing();
  }

  let outcome = null as Outcome | null;
  const result = await withTenant(acc.tenantId, async (tx) => {
    const a = await activeAccount(tx, acc.tenantId, gw, now);
    if (!a) return "no_account";
    const p = await gw.getPayment(a.accessToken, orderId);
    const applied = await applyProviderPayment(tx, p, a, now);
    if (p.externalReference) outcome = { applied, chargeId: p.externalReference, amountCents: p.amountCents };
    return applied;
  });
  if (eventId)
    await db
      .update(paymentEvents)
      .set({ processedAt: sql`now()` })
      .where(eq(paymentEvents.id, eventId));
  if (result === "confirmed") await sendDepositNoticesNow(acc.tenantId, now);
  else if (outcome) await notifyOwnerOutcome(acc.tenantId, outcome, now);
  return { status: 200, result };
}
