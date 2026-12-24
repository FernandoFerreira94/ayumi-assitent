"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Icon, IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { switchToYearlyAction } from "../actions";
import { getPlan } from "../plans";
import type { PlanView } from "../view";
import type { SiteChoice } from "../site-choice";
import { AdjustPlanSheet } from "./AdjustPlanSheet";
import { CancelFlow } from "./CancelFlow";
import { PlanConfirming } from "./PlanConfirming";
import { PlanSheet } from "./PlanSheet";
import { ReadOnlyCard } from "./ReadOnlyCard";
import { Spinner } from "./PlanSheetShell";
import { StayedCard } from "./StayedCard";
import { trialInfo } from "../trial";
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
export function PlanCard({
  view,
  returned = false,
  choice = null,
}: {
  view: PlanView;
  returned?: boolean;
  /** Plano escolhido no site: abre a folha já marcada, só quando ainda dá para assinar. */
  choice?: SiteChoice | null;
}) {
  const [choose, setChoose] = useState(() => !!choice && !returned && (view.state === "none" || view.state === "trial" || view.state === "canceled"));
  const [cancel, setCancel] = useState(false);
  // Cada abertura recomeça o cancelar na etapa 1
  const [cancelRun, setCancelRun] = useState(0);
  const [adjust, setAdjust] = useState(false);
  const [stayed, setStayed] = useState<string | null>(null);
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

  // Fim do período pago (a próxima cobrança é nulada ao cancelar); cai na próxima cobrança se faltar
  const endsAt = view.currentPeriodEnd ?? view.nextPaymentAt;

  // "Só consulta" tem cartão próprio; recém-voltado do Mercado Pago espera a confirmação do pagamento
  if (view.state === "read_only" && !returned) return <ReadOnlyCard view={view} />;

  let body: React.ReactNode;
  switch (stayed ? "stayed" : view.state) {
    case "stayed":
      body = <StayedCard view={view} nextPaymentAt={stayed!} />;
      break;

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

    case "trial": {
      const daysLeft = view.trialEndsAt ? trialInfo(new Date(view.trialEndsAt), new Date()).daysLeft : 0;
      body = (
        <div className="grid gap-3">
          <div className="flex items-center gap-3">
            {head("sparkles", "lavender")}
            <span className="grid">
              <span className="text-lg font-bold">Teste grátis</span>
              <span className="text-sm font-semibold text-muted">Tudo liberado, sem cobrança.</span>
            </span>
          </div>
          <dl>
            <Row label="Faltam">
              <span className="text-3xl font-bold text-primary-text">{daysLeft}</span> {daysLeft === 1 ? "dia" : "dias"}
            </Row>
            <Row label="Grátis até">{fmtPlanDate(view.trialEndsAt)}</Row>
            <Row label="Depois">Escolha um plano</Row>
          </dl>
          <button type="button" onClick={() => setChoose(true)} className="btn-tint min-h-13 rounded-2xl px-5 font-bold">
            Escolher plano
          </button>
          <p className="text-sm text-muted">A cobrança começa quando você assinar.</p>
        </div>
      );
      break;
    }

    case "pending":
    case "read_only":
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
              {endsAt ? (
                <>
                  Você continua usando até <strong>{fmtPlanDate(endsAt)}</strong>.{" "}
                </>
              ) : null}
              Nada é apagado.
            </p>
          ) : (
            <dl>
              {view.courtesyUntil ? <Row label="Grátis até">{fmtPlanDate(view.courtesyUntil)}</Row> : null}
              <Row label={view.trialEndsAt ? "Primeira cobrança" : "Próxima cobrança"}>{fmtPlanDate(view.nextPaymentAt)}</Row>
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
          {view.state === "active" && !ending && plan ? (
            <button
              type="button"
              onClick={() => setAdjust(true)}
              className="btn-glass min-h-12 rounded-2xl px-5 font-bold"
            >
              Ajustar plano
            </button>
          ) : null}
          {view.state === "active" && !ending ? (
            <button
              type="button"
              onClick={() => {
                setCancelRun((n) => n + 1);
                setCancel(true);
              }}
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
      <PlanSheet
        open={choose}
        onOpenChange={setChoose}
        defaultPayerEmail={view.defaultPayerEmail}
        initial={choice}
      />
      {view.planId && view.interval ? (
        <AdjustPlanSheet
          key={`${view.planId}-${view.autoAgenda}`}
          open={adjust}
          onOpenChange={setAdjust}
          planId={view.planId}
          interval={view.interval}
          autoAgenda={view.autoAgenda}
        />
      ) : null}
      <CancelFlow
        key={cancelRun}
        open={cancel}
        onOpenChange={setCancel}
        currentPeriodEnd={view.currentPeriodEnd}
        nextPaymentAt={view.nextPaymentAt}
        offerUsed={view.retentionOfferUsed}
        onStayed={setStayed}
      />
    </>
  );
}
