"use client";

import { useState } from "react";
import { Icon, IconTile } from "@/components/ui/Icon";
import { Botao, BotaoLink } from "@/components/ui/Botao";
import { formatBRL } from "@/lib/dates";
import { getPlan } from "../plans";
import { payHref } from "../site-choice";
import type { PlanView } from "../view";
import { CancelFlow } from "./CancelFlow";
import { primary } from "./pay-shared";
import { previousPlanHref, ReadOnlyCard, resubscribeNote } from "./ReadOnlyCard";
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

/**
 * Cartão do Plano em Ajustes: um estado por vez, como na prancha. Só informa e cancela; cadastrar, assinar e mudar
 * acontecem em /assinar, com o cadastro aberto (`checkoutOpen`).
 */
export function PlanCard({
  view,
  checkoutOpen = false,
  chargeOn = null,
}: {
  view: PlanView;
  checkoutOpen?: boolean;
  /** Dia da primeira cobrança de quem assinar agora (`chargeDay`); null = hoje. */
  chargeOn?: string | null;
}) {
  const [cancel, setCancel] = useState(false);
  // Cada abertura recomeça o cancelar do começo
  const [cancelRun, setCancelRun] = useState(0);
  const [stayed, setStayed] = useState<{ nextPaymentAt: string; offer: NonNullable<PlanView["offer"]> } | null>(null);
  const plan = view.planId ? getPlan(view.planId) : null;

  // Teste ou sem plano: o convite a cadastrar o cartão, com o dia em que ele é cobrado
  const register = checkoutOpen ? (
    <>
      <BotaoLink acao href={payHref()} className={primary}>
        Cadastrar pagamento
      </BotaoLink>
      <p className="text-sm text-muted">
        {chargeOn
          ? `Já pode cadastrar o cartão: a primeira cobrança é só em ${chargeOn}.`
          : "A primeira cobrança é feita hoje, ao cadastrar o cartão."}
      </p>
    </>
  ) : null;

  const head = (icon: "check" | "alert" | "sparkles", tint: "green" | "orange" | "lavender") => (
    <IconTile name={icon} tint={tint} />
  );

  // Fim do período pago (a próxima cobrança é nulada ao cancelar); cai na próxima cobrança se faltar
  const endsAt = view.currentPeriodEnd ?? view.nextPaymentAt;

  if (view.state === "read_only") return <ReadOnlyCard view={view} checkoutOpen={checkoutOpen} chargeOn={chargeOn} />;

  let body: React.ReactNode;
  switch (stayed ? "stayed" : view.state) {
    case "stayed":
      body = <StayedCard {...stayed!} />;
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
          {register}
        </div>
      );
      break;
    }

    case "pending":
      body = (
        <div className="grid gap-3">
          <div className="flex items-center gap-3">
            {head("alert", "orange")}
            <span className="grid">
              <span className="text-lg font-bold">Cadastro do pagamento não concluído</span>
              <span className="text-sm font-semibold text-muted">Se você desistiu no meio, nada foi cobrado.</span>
            </span>
          </div>
          {checkoutOpen ? (
            <BotaoLink acao href={payHref()} className={primary}>
              Continuar
            </BotaoLink>
          ) : null}
        </div>
      );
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
          <Botao como="a"
            href={MP_SUBSCRIPTIONS}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold"
          >
            Trocar cartão no Mercado Pago <Icon name="external" size={16} />
          </Botao>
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
              {view.discountFullCents != null && view.amountCents != null ? (
                <>
                  <Row label="Valor dela">{formatBRL(view.amountCents)}</Row>
                  <Row label="Depois dela">{formatBRL(view.discountFullCents)}</Row>
                </>
              ) : (
                <Row label="Valor">{view.amountCents != null ? formatBRL(view.amountCents) : "-"}</Row>
              )}
              <Row label="Forma">Cartão pelo Mercado Pago</Row>
            </dl>
          )}
          {view.state === "canceled" && checkoutOpen ? (
            <>
              <p className="text-sm font-semibold text-muted">{resubscribeNote(chargeOn)}</p>
              <BotaoLink acao href={previousPlanHref(view)} className={primary}>
                Assinar de novo
              </BotaoLink>
            </>
          ) : null}
          {view.state === "active" && !ending && checkoutOpen ? (
            <BotaoLink href={payHref()} className="btn-glass flex min-h-12 items-center justify-center rounded-2xl px-5 font-bold">
              Mudar plano ou período
            </BotaoLink>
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
              <span className="text-sm font-semibold text-muted">Ainda sem plano.</span>
            </span>
          </div>
          {register}
        </div>
      );
  }

  return (
    <>
      <section aria-label="Plano" className="glass rounded-[1.4rem] p-4">
        {body}
      </section>
      <CancelFlow
        key={cancelRun}
        open={cancel}
        onOpenChange={setCancel}
        currentPeriodEnd={view.currentPeriodEnd}
        nextPaymentAt={view.nextPaymentAt}
        offer={view.offer}
        onStayed={(nextPaymentAt, offer) => setStayed({ nextPaymentAt, offer })}
      />
    </>
  );
}
