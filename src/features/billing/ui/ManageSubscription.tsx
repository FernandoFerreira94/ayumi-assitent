"use client";

import Link from "next/link";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { switchToYearlyAction } from "../actions";
import { getPlan, totalCents } from "../plans";
import type { PlanView } from "../view";
import { AdjustPlanSheet } from "./AdjustPlanSheet";
import { Spinner } from "./PlanSheetShell";
import { fmtPlanDate } from "./status-line";

const MP_SUBSCRIPTIONS = "https://www.mercadopago.com.br/subscriptions";

const primary = "btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-3 last:border-0">
      <dt className="font-semibold text-muted">{label}</dt>
      <dd className="whitespace-nowrap font-bold tabular-nums">{children}</dd>
    </div>
  );
}

/** Quem já assina: trocar o período ou o plano acontece só aqui. */
export function ManageSubscription({ view }: { view: PlanView }) {
  const [switching, setSwitching] = useState(false);
  const [adjust, setAdjust] = useState(false);
  const plan = view.planId ? getPlan(view.planId) : null;
  const pastDue = view.state === "past_due";
  const ending = view.cancelAtPeriodEnd;
  const changeable = view.state === "active" && !ending && !!plan && !!view.interval;
  const yearly = changeable && view.interval === "month";
  const per = view.interval === "year" ? "ano" : "mês";

  async function toYearly() {
    if (switching) return;
    setSwitching(true);
    try {
      const r = await switchToYearlyAction();
      if (!r.ok) {
        notify.error(r.code, () => void toYearly());
        setSwitching(false);
        return;
      }
      window.location.assign(r.data.url);
    } catch {
      notify.error("NETWORK", () => void toYearly());
      setSwitching(false);
    }
  }

  return (
    <div className="m-auto grid w-full max-w-sm gap-4">
      <h1 className="text-3xl font-bold">Seu plano</h1>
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
              <Row label="Valor">{view.amountCents != null ? `${formatBRL(view.amountCents)}/${per}` : "-"}</Row>
            </>
          )}
        </dl>
      </div>

      {pastDue ? (
        <>
          <p className="text-center text-sm font-semibold text-muted">O Mercado Pago tenta de novo nos próximos dias.</p>
          <a href={MP_SUBSCRIPTIONS} target="_blank" rel="noopener noreferrer" className={primary}>
            Trocar cartão no Mercado Pago <Icon name="external" size={16} />
          </a>
        </>
      ) : null}

      {yearly && plan ? (
        <div className="grid gap-2">
          <button type="button" onClick={() => void toYearly()} disabled={switching} className={primary}>
            {switching ? (
              <>
                <Spinner /> Abrindo o Mercado Pago…
              </>
            ) : (
              "Mudar para anual"
            )}
          </button>
          <p className="text-center text-xs font-semibold text-muted">
            {formatBRL(totalCents(plan, "year", view.autoAgenda))} por ano, com 2 meses grátis
          </p>
        </div>
      ) : null}

      {changeable ? (
        <button type="button" onClick={() => setAdjust(true)} className="btn-glass min-h-12 rounded-2xl px-5 font-bold">
          Ajustar plano
        </button>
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
        />
      ) : null}
    </div>
  );
}
