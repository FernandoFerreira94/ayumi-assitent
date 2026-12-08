import "server-only";
import { and, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { billingCourtesyGrants, billingSubscriptions } from "@/db/schema";
import { errCode, log } from "@/lib/log";
import type { BillingGateway } from "./gateway";

type Db = ReturnType<typeof getDb>;

export type CourtesySource = "cancel_offer" | "admin";
export const COURTESY_DAYS = [14, 30, 60, 90] as const;
/** Oferta da tela de cancelar: sempre 14 dias. */
export const RETENTION_OFFER_DAYS = 14;

const DAY_MS = 86_400_000;
/** Cortesia que acabou há mais que isso não manda retomar nada: a pausa passa a ser de outra causa. */
const RESUME_WINDOW_MS = 30 * DAY_MS;

/**
 * Pausa e retomada da cobrança no Mercado Pago. O adaptador real (`createMercadoPagoBilling`) precisa expor
 * `pausePreapproval` (PUT status "paused") e `resumePreapproval` (PUT status "authorized"); sem eles a cortesia
 * por período responde "indisponível" em vez de conceder sem segurar a cobrança.
 */
export interface CourtesyGateway extends BillingGateway {
  pausePreapproval(id: string): Promise<void>;
  resumePreapproval(id: string): Promise<void>;
}

export function supportsCourtesy(gw: BillingGateway): gw is CourtesyGateway {
  const g = gw as Partial<CourtesyGateway>;
  return typeof g.pausePreapproval === "function" && typeof g.resumePreapproval === "function";
}

export type CourtesyErrorCode = "OFFER_USED" | "NO_SUBSCRIPTION" | "NOT_ELIGIBLE" | "UNAVAILABLE";

/** Erro de regra da cortesia; quem chama traduz para o catálogo de erros da tela. */
export class CourtesyError extends Error {
  constructor(readonly code: CourtesyErrorCode) {
    super(code);
    this.name = "CourtesyError";
  }
}

const lock = (tenantId: string) => sql`select pg_advisory_xact_lock(hashtext(${`billing:${tenantId}`}))`;

const pgCode = (e: unknown): string | undefined => {
  const x = e as { code?: string; cause?: { code?: string } } | null;
  return x?.code ?? x?.cause?.code;
};

/**
 * Concede cortesia por período: usa tudo sem pagar e a cobrança volta sozinha no fim.
 * Com assinatura no cartão, pausa a cobrança no MP (se o MP falhar nada é gravado) e empurra
 * `next_payment_at` e `current_period_end` por `days`; `resumeEndedCourtesies` retoma quando acaba.
 * `cancel_offer` vale uma vez por assinatura (lock por estabelecimento + índice único).
 */
export async function grantCourtesy(
  db: Db,
  gw: BillingGateway,
  input: { tenantId: string; days: (typeof COURTESY_DAYS)[number]; source: CourtesySource; reason?: string; grantedBy?: string },
  now: Date,
): Promise<{ endsAt: Date; nextPaymentAt: Date }> {
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(lock(input.tenantId));
      const [sub] = await tx
        .select()
        .from(billingSubscriptions)
        .where(
          and(
            eq(billingSubscriptions.tenantId, input.tenantId),
            inArray(billingSubscriptions.status, ["active", "past_due"]),
          ),
        )
        .for("update");

      if (input.source === "cancel_offer") {
        if (!sub) throw new CourtesyError("NO_SUBSCRIPTION");
        if (sub.status !== "active" || sub.cancelAtPeriodEnd) throw new CourtesyError("NOT_ELIGIBLE");
        const [used] = await tx
          .select({ id: billingCourtesyGrants.id })
          .from(billingCourtesyGrants)
          .where(and(eq(billingCourtesyGrants.subscriptionId, sub.id), eq(billingCourtesyGrants.source, "cancel_offer")));
        if (used) throw new CourtesyError("OFFER_USED");
      }

      // A cortesia soma ao que já está pago: parte da próxima cobrança (ou de agora, se ela já passou)
      const anchor = sub?.nextPaymentAt ?? sub?.currentPeriodEnd ?? now;
      const from = anchor.getTime() > now.getTime() ? anchor : now;
      const endsAt = new Date(from.getTime() + input.days * DAY_MS);

      const holdsCharge = !!sub?.mpPreapprovalId && !sub.cancelAtPeriodEnd;
      if (sub && holdsCharge) {
        if (!supportsCourtesy(gw)) throw new CourtesyError("UNAVAILABLE");
        try {
          await gw.pausePreapproval(sub.mpPreapprovalId!);
        } catch (e) {
          log("warn", "billing_courtesy_pause_failed", errCode(e));
          throw new CourtesyError("UNAVAILABLE");
        }
      }

      await tx.insert(billingCourtesyGrants).values({
        tenantId: input.tenantId,
        subscriptionId: sub?.id ?? null,
        days: input.days,
        source: input.source,
        reason: input.reason ?? null,
        grantedBy: input.grantedBy ?? null,
        startsAt: now,
        endsAt,
      });
      if (sub) {
        await tx
          .update(billingSubscriptions)
          .set({ nextPaymentAt: endsAt, currentPeriodEnd: endsAt, updatedAt: now })
          .where(eq(billingSubscriptions.id, sub.id));
      }
      return { endsAt, nextPaymentAt: endsAt };
    });
  } catch (e) {
    // Segunda oferta que passou do lock (outra instância): o índice único barra do mesmo jeito
    if (pgCode(e) === "23505") throw new CourtesyError("OFFER_USED");
    throw e;
  }
}

/** Cortesia em curso do estabelecimento (a que termina mais tarde), ou null. Lê com a conexão que vier. */
export async function activeCourtesy(
  q: Pick<Db, "select">,
  tenantId: string,
  now: Date,
): Promise<{ endsAt: Date } | null> {
  const [g] = await q
    .select({ endsAt: billingCourtesyGrants.endsAt })
    .from(billingCourtesyGrants)
    .where(and(eq(billingCourtesyGrants.tenantId, tenantId), gt(billingCourtesyGrants.endsAt, now)))
    .orderBy(sql`${billingCourtesyGrants.endsAt} desc`)
    .limit(1);
  return g ?? null;
}

/**
 * Retoma no MP a cobrança das assinaturas cuja cortesia acabou e que ainda estão pausadas lá.
 * Só considera cortesia encerrada nos últimos 30 dias, sem outra em curso, e só retoma se o MP diz `paused`:
 * repetir a rodada não faz nada. Falha numa linha não para as outras. Devolve quantas foram retomadas.
 */
export async function resumeEndedCourtesies(gw: BillingGateway, now: Date): Promise<number> {
  if (!supportsCourtesy(gw)) return 0;
  const db = getDb();
  const rows = await db
    .selectDistinct({ id: billingSubscriptions.id, mp: billingSubscriptions.mpPreapprovalId })
    .from(billingCourtesyGrants)
    .innerJoin(billingSubscriptions, eq(billingSubscriptions.id, billingCourtesyGrants.subscriptionId))
    .where(
      and(
        sql`${billingCourtesyGrants.endsAt} <= ${now.toISOString()}::timestamptz`,
        sql`${billingCourtesyGrants.endsAt} > ${new Date(now.getTime() - RESUME_WINDOW_MS).toISOString()}::timestamptz`,
        eq(billingSubscriptions.status, "active"),
        eq(billingSubscriptions.cancelAtPeriodEnd, false),
        isNotNull(billingSubscriptions.mpPreapprovalId),
        sql`not exists (select 1 from billing_courtesy_grants g2
          where g2.tenant_id = ${billingSubscriptions.tenantId} and g2.ends_at > ${now.toISOString()}::timestamptz)`,
      ),
    );

  let resumed = 0;
  for (const r of rows) {
    try {
      if ((await gw.getPreapproval(r.mp!)).status !== "paused") continue;
      await gw.resumePreapproval(r.mp!);
      resumed++;
    } catch (e) {
      log("warn", "billing_courtesy_resume_failed", errCode(e));
    }
  }
  return resumed;
}
