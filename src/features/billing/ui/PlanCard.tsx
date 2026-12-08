"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { switchToYearlyAction } from "../actions";
import { getPlan } from "../plans";
import type { PlanView } from "../view";
import { CancelPlanSheet } from "./CancelPlanSheet";
import { PlanConfirming } from "./PlanConfirming";
import { PlanSheet } from "./PlanSheet";
import { Spinner } from "./PlanSheetShell";
import { fmtPlanDate } from "./status-line";

const MP_SUBSCRIPTIONS = "https://www.mercadopago.com.br/subscriptions";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 last:border-0">
      <dt className="text-sm font-semibold text-muted">{label}</dt>
      <dd className="text-right text-sm font-bold">{children}</dd>
    </div>
  );
}

/** Cartão do Plano em Ajustes: um estado por vez, como na prancha. `returned` = acabou de voltar do Mercado Pago. */
export function PlanCard({ view, returned = false }: { view: PlanView; returned?: boolean }) {
  const [choose, setChoose] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [switching, setSwitching] = useState(false);
  const plan = view.planId ? getPlan(view.planId) : null;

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

  const head = (icon: "check" | "alert" | "sparkles", tint: "green" | "orange" | "lavender") => (
    <IconTile name={icon} tint={tint} />
  );

  let body: React.ReactNode;
  switch (view.state) {
    case "courtesy":
      body = (
        <div className="flex items-center gap-3">
          {head("check", "green")}
          <span className="grid">
            <span className="text-lg font-bold">Cortesia</span>
            <span className="text-sm font-semibold text-muted">Tudo liberado, sem cobrança.</span>
          </span>
        </div>
      );
      break;

    case "pending":
      body = <PlanConfirming poll={returned} />;
      break;

    case "past_due":
      body = (
        <div className="grid gap-3">
          <div className="flex items-center gap-3">
            {head("alert", "orange")}
            <span className="grid">
              <span className="text-lg font-bold">Não conseguimos cobrar</span>
              <span className="text-sm font-semibold text-muted">O Mercado Pago tenta de novo nos próximos dias.</span>
            </span>
          </div>
          <a
            href={MP_SUBSCRIPTIONS}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold"
          >
            Trocar cartão no Mercado Pago <Icon name="external" size={16} />
          </a>
        </div>
      );
      break;

    case "active":
    case "canceled": {
      const ending = view.cancelAtPeriodEnd || view.state === "canceled";
      body = (
        <div className="grid gap-3">
          <div className="flex items-center gap-3">
            {head(ending ? "alert" : "check", ending ? "orange" : "green")}
            <span className="grid">
              <span className="text-lg font-bold">
                {plan?.name ?? "Plano"} · {view.interval === "year" ? "Anual" : "Mensal"}
              </span>
              <span className="text-sm font-semibold text-muted">
                {view.state === "canceled" ? "Assinatura cancelada" : ending ? "Cancelamento agendado" : "Assinatura ativa"}
              </span>
            </span>
          </div>
          {ending ? (
            <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
              {view.nextPaymentAt ? (
                <>
                  Você continua usando até <strong>{fmtPlanDate(view.nextPaymentAt)}</strong>.{" "}
                </>
              ) : null}
              Nada é apagado.
            </p>
          ) : (
            <dl>
              <Row label="Próxima cobrança">{fmtPlanDate(view.nextPaymentAt)}</Row>
              <Row label="Valor">{view.amountCents != null ? formatBRL(view.amountCents) : "-"}</Row>
              <Row label="Forma">Cartão pelo Mercado Pago</Row>
            </dl>
          )}
          {view.state === "active" && !ending && view.interval === "month" ? (
            <button
              type="button"
              onClick={() => void toYearly()}
              disabled={switching}
              className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
            >
              {switching ? (
                <>
                  <Spinner /> Abrindo o Mercado Pago…
                </>
              ) : (
                "Mudar para anual (2 meses grátis)"
              )}
            </button>
          ) : null}
          {view.state === "canceled" ? (
            <button
              type="button"
              onClick={() => setChoose(true)}
              className="btn-tint min-h-12 rounded-2xl px-5 font-bold"
            >
              Assinar de novo
            </button>
          ) : null}
          {view.state === "active" && !ending ? (
            <button
              type="button"
              onClick={() => setCancel(true)}
              className="min-h-12 rounded-2xl px-5 font-bold text-fail active:opacity-60"
            >
              Cancelar assinatura
            </button>
          ) : null}
        </div>
      );
      break;
    }

    default:
      body = (
        <div className="grid gap-3">
          <div className="flex items-center gap-3">
            {head("sparkles", "lavender")}
            <span className="grid">
              <span className="text-lg font-bold">Seu estabelecimento</span>
              <span className="text-sm font-semibold text-muted">Ainda sem plano. Escolha o seu para assinar.</span>
            </span>
          </div>
          <button type="button" onClick={() => setChoose(true)} className="btn-tint min-h-13 rounded-2xl px-5 font-bold">
            Escolher plano
          </button>
        </div>
      );
  }

  return (
    <>
      <section aria-label="Plano" className="glass rounded-[1.4rem] p-4">
        {body}
      </section>
      <PlanSheet open={choose} onOpenChange={setChoose} defaultPayerEmail={view.defaultPayerEmail} />
      <CancelPlanSheet open={cancel} onOpenChange={setCancel} until={view.nextPaymentAt} />
    </>
  );
}
