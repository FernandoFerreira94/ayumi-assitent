import { and, eq, gt, isNotNull } from "drizzle-orm";
import type { getDb, Tx } from "@/db/client";
import { billingCourtesyGrants, billingPayments, billingSubscriptions, tenants, type BillingPayStatus, type PendingPlanChange } from "@/db/schema";
import { rememberPlan } from "./plan-before";
import { reportBillingProblem } from "./alert";
import { chargeStartAt } from "./first-charge";
import type { BillingGateway, MpAuthorizedPayment, MpPreapproval } from "./gateway";
import { log } from "@/lib/log";
import { loadPaidPeriod } from "./paid-period";
import { getPlan } from "./plans";
import { isStrayPreapproval, mapPreapprovalStatus, matchesPlan } from "./rules";

type Db = ReturnType<typeof getDb>;

export type Applied = "activated" | "past_due" | "canceled" | "unchanged" | "ignored";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Pagamento devolvido/contestado não volta a "aprovado" por uma leitura atrasada. */
const FINAL_PAY: readonly BillingPayStatus[] = ["refunded", "charged_back"];

const laterOf = (a: Date | null, b: Date | null): Date | null => (a && b ? (a > b ? a : b) : (a ?? b));

/** `tenants.plan` segue o que é pago: gravar sempre na mesma transação que muda o plano da assinatura. */
export async function syncAccountPlan(tx: Tx, tenantId: string, planId: string): Promise<void> {
  const kind = getPlan(planId)?.kind;
  if (kind) await tx.update(tenants).set({ plan: kind }).where(eq(tenants.id, tenantId));
}

/**
 * Aplica o preapproval lido na API do MP. Decide só pelo objeto lido (nunca pela ordem
 * dos avisos), em uma transação com a linha da assinatura travada. Não chama o MP:
 * se `cancelOldMpId` vier, quem chamou cancela essa preapproval no MP depois do commit. É a antiga de uma troca
 * (vem de novo nos reenvios enquanto a nova estiver ativa: o cancelamento precisa ser confirmado) ou a de uma
 * linha já vencida que o MP ainda pode cobrar (essa última também avisa o admin: cobrança na hora pede estorno).
 */
export async function applyPreapproval(
  db: Db,
  mp: MpPreapproval,
  now: Date,
): Promise<{ applied: Applied; tenantId?: string; cancelOldMpId?: string }> {
  const ref = mp.externalReference;
  if (!ref || !UUID.test(ref)) return { applied: "ignored" };

  let stray: string | undefined;
  const result = await db.transaction(async (tx): Promise<{ applied: Applied; tenantId?: string; cancelOldMpId?: string }> => {
    const [sub] = await tx
      .select()
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.id, ref))
      .for("update");
    if (!sub) return { applied: "ignored" as const };
    // Antes das outras conferências: a sobra de uma linha vencida é cancelada mesmo com outro id ou valor
    if (isStrayPreapproval(sub.status, mp.status)) {
      stray = sub.id;
      return { applied: "ignored" as const, tenantId: sub.tenantId, cancelOldMpId: mp.id };
    }
    if (sub.mpPreapprovalId && sub.mpPreapprovalId !== mp.id) return { applied: "ignored" as const };
    if (!matchesPlan(sub, mp)) return { applied: "ignored" as const };

    const target = mapPreapprovalStatus(mp.status, sub.status);
    const adopt = sub.mpPreapprovalId ? {} : { mpPreapprovalId: mp.id };

    // paused só vira past_due para quem estava ativo; pendente pausada não ocupa a vaga de assinatura vigente
    // past_due (cobrança recusada ou pausa) só sai por pagamento aprovado (applyAuthorizedPayment): um "authorized" não basta
    let next = target === "past_due" && sub.status !== "active" && sub.status !== "past_due" ? sub.status : target;
    if (next === "active" && sub.status === "past_due") next = "past_due";

    // Cortesia em curso: a pausa da cobrança é nossa, não é cobrança recusada, e a data da próxima cobrança já foi empurrada
    const [courtesy] = await tx
      .select({ id: billingCourtesyGrants.id })
      .from(billingCourtesyGrants)
      .where(and(eq(billingCourtesyGrants.tenantId, sub.tenantId), gt(billingCourtesyGrants.endsAt, now)))
      .limit(1);
    if (courtesy && target === "past_due") next = sub.status;

    // Assinou no teste ou com período já pago: vale até o fim dele sem cobrar, mesmo que o MP não devolva a data
    // ou devolva uma anterior
    const [tenant] = await tx
      .select({ trialEndsAt: tenants.trialEndsAt })
      .from(tenants)
      .where(eq(tenants.id, sub.tenantId));
    const paid = courtesy ? null : await loadPaidPeriod(tx, sub.tenantId, now);
    const firstCharge = courtesy ? null : chargeStartAt(tenant.trialEndsAt, paid?.until ?? null, now);
    const activeNextPayment = laterOf(mp.nextPaymentAt, firstCharge);
    // O MP pode estar para cobrar antes do fim do teste: a tela mostra o fim dele, então fica o registro
    if (next === "active" && firstCharge && mp.nextPaymentAt && mp.nextPaymentAt < tenant.trialEndsAt) {
      log("warn", "billing_next_payment_before_trial_end", { subscription: sub.id });
    }

    if (next === sub.status) {
      const paying = (sub.status === "active" || sub.status === "past_due") && !courtesy;
      const nextPaymentAt = !paying ? null : sub.status === "active" ? activeNextPayment : mp.nextPaymentAt;
      const changed =
        Object.keys(adopt).length > 0 || (nextPaymentAt && nextPaymentAt.getTime() !== sub.nextPaymentAt?.getTime());
      if (changed) {
        // Fim do período pago acompanha a próxima cobrança de quem está em dia
        const period = nextPaymentAt && sub.status === "active" ? { currentPeriodEnd: nextPaymentAt } : {};
        await tx
          .update(billingSubscriptions)
          .set({ ...adopt, ...(nextPaymentAt ? { nextPaymentAt } : {}), ...period, updatedAt: now })
          .where(eq(billingSubscriptions.id, sub.id));
      }
      // Reenvio depois de a antiga ter sido cancelada aqui: devolve o id de novo até o MP confirmar o cancelamento (quem chama confere)
      let retryCancelMpId: string | undefined;
      if (sub.status === "active" && sub.replacesId) {
        const [old] = await tx.select().from(billingSubscriptions).where(eq(billingSubscriptions.id, sub.replacesId));
        if (old && old.tenantId === sub.tenantId && old.status === "canceled") {
          retryCancelMpId = old.mpPreapprovalId ?? undefined;
        }
      }
      return { applied: "unchanged" as const, tenantId: sub.tenantId, cancelOldMpId: retryCancelMpId };
    }

    if (next === "canceled" || next === "expired") {
      await tx
        .update(billingSubscriptions)
        .set({ ...adopt, status: next, ...(next === "canceled" ? { canceledAt: now } : {}), nextPaymentAt: null, updatedAt: now })
        .where(eq(billingSubscriptions.id, sub.id));
      return { applied: "canceled" as const, tenantId: sub.tenantId };
    }

    if (next === "past_due") {
      await tx
        .update(billingSubscriptions)
        .set({ ...adopt, status: "past_due", nextPaymentAt: mp.nextPaymentAt, updatedAt: now })
        .where(eq(billingSubscriptions.id, sub.id));
      return { applied: "past_due" as const, tenantId: sub.tenantId };
    }

    await rememberPlan(tx, sub.tenantId);
    // next === "active": libera a vaga da assinatura vigente que esta substitui (índice único) antes de ativar
    let cancelOldMpId: string | undefined;
    if (sub.replacesId) {
      const [old] = await tx
        .select()
        .from(billingSubscriptions)
        .where(eq(billingSubscriptions.id, sub.replacesId))
        .for("update");
      if (old && old.tenantId === sub.tenantId && (old.status === "active" || old.status === "past_due")) {
        await tx
          .update(billingSubscriptions)
          .set({ status: "canceled", canceledAt: now, nextPaymentAt: null, updatedAt: now })
          .where(and(eq(billingSubscriptions.id, old.id), eq(billingSubscriptions.tenantId, sub.tenantId)));
        cancelOldMpId = old.mpPreapprovalId ?? undefined;
      }
    }
    await tx
      .update(billingSubscriptions)
      .set({
        ...adopt,
        status: "active",
        nextPaymentAt: activeNextPayment,
        currentPeriodEnd: activeNextPayment ?? sub.currentPeriodEnd,
        updatedAt: now,
      })
      .where(eq(billingSubscriptions.id, sub.id));
    // Reativar sai do "só consulta" na mesma transação: o job do dia seguinte não apaga nada
    await tx
      .update(tenants)
      .set({ readOnlySince: null, purgeAt: null, purgeWarnedAt: null })
      .where(eq(tenants.id, sub.tenantId));
    await syncAccountPlan(tx, sub.tenantId, sub.planId);
    return { applied: "activated" as const, tenantId: sub.tenantId, cancelOldMpId };
  });
  // Depois do commit e sem aguardar: o aviso não atrasa a resposta ao MP
  if (stray) void reportBillingProblem("billing_authorization_on_expired", stray);
  return result;
}

/**
 * Aplica uma cobrança do ciclo (authorized_payment) lida na API. `mpSubscriptionId` é o id
 * do preapproval a que ela pertence. Registra o pagamento (um por `mp_payment_id`) e ajusta
 * a assinatura: recusado/devolvido/contestado → past_due; aprovado → active.
 */
export async function applyAuthorizedPayment(
  db: Db,
  ap: MpAuthorizedPayment,
  mpSubscriptionId: string,
  now: Date,
): Promise<{ applied: Applied; tenantId?: string; settle?: PendingSettle }> {
  if (ap.preapprovalId !== mpSubscriptionId) return { applied: "ignored" };

  return db.transaction(async (tx) => {
    const [sub] = await tx
      .select()
      .from(billingSubscriptions)
      .where(eq(billingSubscriptions.mpPreapprovalId, mpSubscriptionId))
      .for("update");
    if (!sub) return { applied: "ignored" as const };
    const [existing] = ap.paymentId
      ? await tx.select().from(billingPayments).where(eq(billingPayments.mpPaymentId, ap.paymentId))
      : [];
    if (existing && existing.subscriptionId !== sub.id) return { applied: "ignored" as const };
    // Pagamento já registrado vale pelo valor da época: o estorno pode chegar depois de o valor da assinatura mudar
    if (ap.amountCents !== sub.amountCents && ap.amountCents !== existing?.amountCents) {
      return { applied: "ignored" as const };
    }
    // Cobrança agendada, ainda sem pagamento no MP: nada a registrar
    if (!ap.paymentId) return { applied: "unchanged" as const, tenantId: sub.tenantId };

    let status: BillingPayStatus = ap.paymentStatus;
    if (existing && FINAL_PAY.includes(existing.status) && !FINAL_PAY.includes(status)) status = existing.status;

    if (!existing) {
      await tx.insert(billingPayments).values({
        tenantId: sub.tenantId,
        subscriptionId: sub.id,
        mpPaymentId: ap.paymentId,
        amountCents: ap.amountCents,
        status,
        statusDetail: ap.statusDetail ?? null,
        paidAt: ap.paidAt,
      });
    } else if (existing.status !== status || existing.paidAt?.getTime() !== ap.paidAt?.getTime()) {
      await tx
        .update(billingPayments)
        .set({ status, statusDetail: ap.statusDetail ?? existing.statusDetail, paidAt: ap.paidAt ?? existing.paidAt })
        .where(eq(billingPayments.id, existing.id));
    }

    // Descida de faixa/Agenda desligada agendada: vale a partir da primeira cobrança aprovada depois do pedido.
    // Quem chama atualiza o valor no MP e só então grava (settlePendingChange); repetir não faz mal.
    const pc = sub.pendingChange;
    const settle: PendingSettle | undefined =
      status === "approved" && pc && sub.mpPreapprovalId && ap.paidAt && ap.paidAt.getTime() > Date.parse(pc.requestedAt)
        ? { subscriptionId: sub.id, mpPreapprovalId: sub.mpPreapprovalId, change: pc }
        : undefined;
    const extra = settle ? { settle } : {};

    // Só mexe na assinatura quando esta leitura traz novidade sobre o pagamento
    if (existing && existing.status === status) return { applied: "unchanged" as const, tenantId: sub.tenantId, ...extra };

    let target: "active" | "past_due" | null = null;
    if (status === "rejected" || status === "refunded" || status === "charged_back") {
      if (sub.status === "active") target = "past_due";
    } else if (status === "approved") {
      if (sub.status === "past_due") target = "active";
    }
    if (!target) return { applied: "unchanged" as const, tenantId: sub.tenantId, ...extra };

    await tx
      .update(billingSubscriptions)
      .set({ status: target, updatedAt: now })
      .where(eq(billingSubscriptions.id, sub.id));
    return {
      applied: target === "active" ? ("activated" as const) : ("past_due" as const),
      tenantId: sub.tenantId,
      ...extra,
    };
  });
}

export type PendingSettle = { subscriptionId: string; mpPreapprovalId: string; change: PendingPlanChange };

/**
 * Efetiva a mudança agendada: primeiro o valor no MP (se falhar, nada muda aqui e o aviso é reenviado),
 * depois a linha. O filtro por `pending_change` não nulo torna o segundo passo seguro de repetir.
 */
export async function settlePendingChange(db: Db, gw: BillingGateway, s: PendingSettle, now: Date): Promise<void> {
  await gw.updatePreapprovalAmount(s.mpPreapprovalId, s.change.amountCents);
  await db.transaction(async (tx) => {
    const [sub] = await tx
      .select({ tenantId: billingSubscriptions.tenantId })
      .from(billingSubscriptions)
      .where(and(eq(billingSubscriptions.id, s.subscriptionId), isNotNull(billingSubscriptions.pendingChange)));
    if (!sub) return;
    await rememberPlan(tx, sub.tenantId);
    const [row] = await tx
      .update(billingSubscriptions)
      .set({
        planId: s.change.planId,
        autoAgenda: s.change.autoAgenda,
        amountCents: s.change.amountCents,
        pendingChange: null,
        updatedAt: now,
      })
      .where(and(eq(billingSubscriptions.id, s.subscriptionId), isNotNull(billingSubscriptions.pendingChange)))
      .returning({ tenantId: billingSubscriptions.tenantId, status: billingSubscriptions.status });
    if (row?.status === "active" || row?.status === "past_due") await syncAccountPlan(tx, row.tenantId, s.change.planId);
  });
}
