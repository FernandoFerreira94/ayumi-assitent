"use client";

import Link from "next/link";
import { useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { Botao } from "@/components/ui/Botao";
import { formatBRL } from "@/lib/dates";
import { switchToYearlyAction } from "../actions";
import { getPlan, totalCents } from "../plans";
import type { PlanView } from "../view";
import { AdjustPlanSheet } from "./AdjustPlanSheet";
import { primary, Row, useCheckoutRedirect } from "./pay-shared";
import { Spinner } from "./PlanSheetShell";
import { fmtPlanDate } from "./status-line";

const MP_SUBSCRIPTIONS = "https://www.mercadopago.com.br/subscriptions";

/** Quem já assina: trocar o período ou o plano acontece só aqui. */
export function ManageSubscription({
  view,
  yearlyUnconfirmed = false,
}: {
  view: PlanView;
  /** Voltou da troca para anual e a assinatura segue mensal. */
  yearlyUnconfirmed?: boolean;
}) {
  const { busy: switching, go: toYearly } = useCheckoutRedirect(switchToYearlyAction);
  const [adjust, setAdjust] = useState(false);
  const plan = view.planId ? getPlan(view.planId) : null;
  const pastDue = view.state === "past_due";
  const ending = view.cancelAtPeriodEnd;
  const changeable = view.state === "active" && !ending && !!plan && !!view.interval;
  const yearly = changeable && view.interval === "month";
  const per = view.interval === "year" ? "ano" : "mês";

  return (
    <div className="m-auto grid w-full max-w-sm gap-4">
      <h1 className="text-3xl font-bold">Seu plano</h1>
      {yearlyUnconfirmed ? (
        <p role="status" className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
          A troca para o anual ainda não foi confirmada. Se você concluiu o cadastro, ela aparece em instantes; se
          desistiu, nada muda.
        </p>
      ) : null}
      <div className="glass rounded-3xl px-5 py-1">
        <div className="flex items-center justify-between gap-3 border-b border-line py-3">
          <p className="font-bold">
            {plan?.name ?? "Plano"}, {view.interval === "year" ? "anual" : "mensal"}
          </p>
          <span
            className={`rounded-full px-3 py-1 text-xs font-bold ${pastDue || ending ? "bg-wait-bg text-wait" : "bg-ok-bg text-ok"}`}
          >
            {pastDue ? "Cobrança recusada" : ending ? "Cancelado" : "Ativo"}
          </span>
        </div>
        <dl>
          {ending ? (
            <Row label="Vale até">{fmtPlanDate(view.currentPeriodEnd ?? view.nextPaymentAt)}</Row>
          ) : (
            <>
              {view.courtesyUntil ? <Row label="Grátis até">{fmtPlanDate(view.courtesyUntil)}</Row> : null}
              <Row label={view.trialEndsAt ? "Primeira cobrança" : "Próxima cobrança"}>{fmtPlanDate(view.nextPaymentAt)}</Row>
              {view.discountFullCents != null && view.amountCents != null ? (
                <>
                  <Row label="Valor dela">{formatBRL(view.amountCents)}</Row>
                  <Row label="Depois dela">{`${formatBRL(view.discountFullCents)}/${per}`}</Row>
                </>
              ) : (
                <Row label="Valor">{view.amountCents != null ? `${formatBRL(view.amountCents)}/${per}` : "-"}</Row>
              )}
            </>
          )}
        </dl>
      </div>

      {pastDue ? (
        <>
          <p className="text-center text-sm font-semibold text-muted">O Mercado Pago tenta de novo nos próximos dias.</p>
          <Botao como="a" acao href={MP_SUBSCRIPTIONS} target="_blank" rel="noopener noreferrer" className={primary}>
            Trocar cartão no Mercado Pago <Icon name="external" size={16} />
          </Botao>
        </>
      ) : null}

      {yearly && plan ? (
        <div className="grid gap-2">
          <Botao acao type="button" onClick={() => void toYearly()} disabled={switching} className={primary}>
            {switching ? (
              <>
                <Spinner /> Abrindo o Mercado Pago…
              </>
            ) : (
              "Mudar para anual"
            )}
          </Botao>
          <p className="text-center text-xs font-semibold text-muted">
            {formatBRL(totalCents(plan, "year", view.autoAgenda))} por ano, com 2 meses grátis
          </p>
        </div>
      ) : null}

      {changeable ? (
        <Botao type="button" onClick={() => setAdjust(true)} className="btn-glass min-h-12 rounded-2xl px-5 font-bold">
          Ajustar plano
        </Botao>
      ) : null}
      <Link href="/ajustes/plano" className="flex min-h-11 items-center justify-center font-bold text-primary-text">
        Ver meu plano
      </Link>

      {changeable && view.planId && view.interval ? (
        <AdjustPlanSheet
          key={`${view.planId}-${view.autoAgenda}`}
          open={adjust}
          onOpenChange={setAdjust}
          planId={view.planId}
          interval={view.interval}
          autoAgenda={view.autoAgenda}
          accountPlan={view.accountPlan}
        />
      ) : null}
    </div>
  );
}
