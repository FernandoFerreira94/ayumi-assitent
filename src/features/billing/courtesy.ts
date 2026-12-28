import "server-only";
import { and, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/db/client";
import { billingCourtesyGrants, billingSubscriptions } from "@/db/schema";
import { errCode, log } from "@/lib/log";
import { forTransaction, type BillingGateway } from "./gateway";
import { cancelOrThrow, expireRow, readLink } from "./preapproval";

type Db = ReturnType<typeof getDb>;

export type CourtesySource = "cancel_offer" | "admin";
export const COURTESY_DAYS = [14, 30, 60, 90] as const;

const DAY_MS = 86_400_000;
/** Cortesia que acabou há mais que isso não manda retomar nada: a pausa passa a ser de outra causa. */
const RESUME_WINDOW_MS = 30 * DAY_MS;

export type CourtesyErrorCode = "OFFER_USED" | "NO_SUBSCRIPTION" | "NOT_ELIGIBLE" | "UNAVAILABLE";

/** Erro de regra da cortesia; quem chama traduz para o catálogo de erros da tela. */
export class CourtesyError extends Error {
  constructor(readonly code: CourtesyErrorCode) {
    super(code);
    this.name = "CourtesyError";
  }
}

/** Lock de cobrança do estabelecimento: quem escreve valor ou pausa no MP passa por ele. */
export const billingLock = (tenantId: string) => sql`select pg_advisory_xact_lock(hashtext(${`billing:${tenantId}`}))`;

export const pgCode = (e: unknown): string | undefined => {
  const x = e as { code?: string; cause?: { code?: string } } | null;
  return x?.code ?? x?.cause?.code;
};

/**
 * Concede cortesia por período: usa tudo sem pagar e a cobrança volta sozinha no fim.
 * Com assinatura no cartão, pausa a cobrança no MP (se o MP falhar nada é gravado) e empurra
 * `next_payment_at` e `current_period_end` por `days`; `resumeEndedCourtesies` retoma quando acaba.
 * Link anual ainda pendente cobraria durante a cortesia: é cancelado no MP, confirmado, antes da pausa. Falhou o
 * cancelamento, ou o link já está autorizado lá: nada é gravado nem pausado. Se a pausa falhar depois do
 * cancelamento, a linha fica pendente com link morto, que o checkout e o `billing-sync` já vencem.
 */
export async function grantCourtesy(
  db: Db,
  gw: BillingGateway,
  input: {
    tenantId: string;
    days: (typeof COURTESY_DAYS)[number];
    source: "admin";
    reason?: string;
    grantedBy?: string;
  },
  now: Date,
): Promise<{ endsAt: Date; nextPaymentAt: Date }> {
  const mp = await forTransaction(gw);
  return db.transaction(async (tx) => {
    await tx.execute(billingLock(input.tenantId));
    // Mesma ordem do checkout: a pendente travada antes de ler a vigente
    const [pending] = await tx
      .select()
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.tenantId, input.tenantId), eq(billingSubscriptions.status, "pending")))
      .for("update");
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

    // A cortesia soma ao que já está pago: parte da próxima cobrança (ou de agora, se ela já passou)
    const anchor = sub?.nextPaymentAt ?? sub?.currentPeriodEnd ?? now;
    const from = anchor.getTime() > now.getTime() ? anchor : now;
    const endsAt = new Date(from.getTime() + input.days * DAY_MS);

    const yearly = pending?.replacesId ? pending : undefined;
    if (yearly?.mpPreapprovalId) {
      try {
        const link = await readLink(mp, yearly.mpPreapprovalId);
        // Já autorizada: quem ativa é o aviso ou o billing-sync; depois a cortesia pausa a anual
        if (link?.status === "authorized" || link?.status === "paused") throw new CourtesyError("UNAVAILABLE");
        if (link?.status === "pending") await cancelOrThrow(mp, yearly.mpPreapprovalId);
      } catch (e) {
        if (e instanceof CourtesyError) throw e;
        log("warn", "billing_courtesy_cancel_failed", errCode(e));
        throw new CourtesyError("UNAVAILABLE");
      }
    }

    const holdsCharge = !!sub?.mpPreapprovalId && !sub.cancelAtPeriodEnd;
    if (sub && holdsCharge) {
      try {
        await mp.pausePreapproval(sub.mpPreapprovalId!);
      } catch (e) {
        log("warn", "billing_courtesy_pause_failed", errCode(e));
        throw new CourtesyError("UNAVAILABLE");
      }
    }

    if (yearly) await expireRow(tx, yearly.id, now);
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
  const db = getDb();
  const rows = await db
    .selectDistinct({ id: billingSubscriptions.id, mp: billingSubscriptions.mpPreapprovalId })
    .from(billingCourtesyGrants)
    .innerJoin(billingSubscriptions, eq(billingSubscriptions.id, billingCourtesyGrants.subscriptionId))
    .where(
      and(
        sql`${billingCourtesyGrants.endsAt} <= ${now.toISOString()}::timestamptz`,
        sql`${billingCourtesyGrants.endsAt} > ${new Date(now.getTime() - RESUME_WINDOW_MS).toISOString()}::timestamptz`,
        // 0 dias = desconto da proposta, sem pausa: nada a retomar
        gt(billingCourtesyGrants.days, 0),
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
