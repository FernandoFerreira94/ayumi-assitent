"use client";

import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao, BotaoLink } from "@/components/ui/Botao";
import { Mascot } from "@/components/brand/Mascot";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/lib/dates";
import { startSubscriptionAction } from "../actions";
import { canBuy, leavesEmpresaWarning, type AccountPlan } from "../buyable";
import { entitlementsFor } from "../entitlements";
import {
  AUTO_AGENDA_AVAILABLE,
  autoAgendaPriceCents,
  monthlyEquivalentCents,
  PLANS,
  totalCents,
  type BillingInterval,
  type Plan,
} from "../plans";
import { chargeDay } from "../pay-state";
import { loginHref, type SiteChoice } from "../site-choice";
import { primary, Row, useCheckoutRedirect } from "./pay-shared";
import { Spinner } from "./PlanSheetShell";
import { fmtPlanDate } from "./status-line";
import { useServerNow } from "./useServerNow";
import { Aba, Abas } from "@/components/ui/Abas";

function TeamTooBig({ plan, team, onBack }: { plan: Plan; team: number; onBack: () => void }) {
  const { seats } = entitlementsFor(plan.id, false);
  return (
    <div className="m-auto grid w-full max-w-sm justify-items-center gap-4 text-center">
      <Mascot size={112} />
      <h1 className="text-balance text-3xl font-bold">Sua equipe não cabe nesse plano</h1>
      <p className="font-semibold text-muted">
        Sua equipe tem {team} pessoas e o plano {plan.name} é para {seats === 1 ? "1 pessoa" : `até ${seats}`}. Nada foi
        cobrado e ninguém foi desativado.
      </p>
      <BotaoLink acao href="/equipe" className={primary}>
        Ver minha equipe
      </BotaoLink>
      <Botao type="button" onClick={onBack} className="btn-glass min-h-12 w-full rounded-2xl px-5 font-bold">
        Escolher outro plano
      </Botao>
    </div>
  );
}

/**
 * Preço, Mensal/Anual e o botão da vez. Com `payerEmail` cadastra o cartão no Mercado Pago; sem ele (visitante)
 * leva ao login com a escolha na URL. O valor cobrado é recalculado no servidor.
 */
export function PayForm({
  initial,
  trialEndsAt,
  paidUntil,
  paidApproved,
  serverNow,
  payerEmail,
  accountPlan,
}: {
  initial: SiteChoice;
  accountPlan: AccountPlan;
  trialEndsAt: string | null;
  /** Fim do período já pago de uma assinatura cancelada. */
  paidUntil: string | null;
  paidApproved: boolean;
  serverNow: string;
  payerEmail: string | null;
}) {
  const [planId, setPlanId] = useState<Plan["id"]>(initial.planId);
  const [interval, setInterval] = useState<BillingInterval>(initial.interval);
  const [autoAgenda, setAutoAgenda] = useState(initial.autoAgenda);
  const [email, setEmail] = useState(payerEmail ?? "");
  // Equipe maior que o plano escolhido: o servidor recusou e a tela explica
  const [tooBig, setTooBig] = useState<number | null>(null);
  const router = useRouter();
  const emailHelpId = useId();
  const { now, read, refresh } = useServerNow(serverNow);
  const day = chargeDay(trialEndsAt, paidUntil, now);
  const paid = paidUntil && Date.parse(paidUntil) > now.getTime() ? fmtPlanDate(paidUntil) : null;
  const { busy, go: subscribe } = useCheckoutRedirect(
    () => startSubscriptionAction({ planId, interval, autoAgenda, payerEmail: email, shownDay: day }),
    {
      // O que a tela promete pode ter vencido: se mudou, mostra a nova data e não envia neste toque
      mayOpen: () => {
        const fresh = read();
        if (chargeDay(trialEndsAt, paidUntil, fresh) === day) return true;
        refresh(fresh);
        return false;
      },
      handled: (r) => {
        if (r.code === "BILLING_SEATS_EXCEED") {
          setTooBig(Number(r.field));
          return true;
        }
        if (r.field !== "shownDay") return false;
        notify.problem("A data da cobrança mudou", "Confira e toque de novo.");
        router.refresh();
        return true;
      },
    },
  );

  const offered = PLANS.filter((p) => canBuy(p, accountPlan));
  const plan = offered.find((p) => p.id === planId) ?? offered[0];
  if (!plan) return null;
  if (tooBig !== null) return <TeamTooBig plan={plan} team={tooBig} onBack={() => setTooBig(null)} />;
  const total = totalCents(plan, interval, autoAgenda);
  const perMonth = interval === "year" ? Math.round(total / 12) : total;
  const warning = leavesEmpresaWarning(accountPlan, plan.id);

  return (
    <div className="my-auto grid gap-4 md:grid-cols-[1fr_420px] md:items-center md:gap-16">
      <div>
        <Mascot size={104} className="mb-5 hidden md:block" />
        <h1 className="text-balance text-3xl font-bold md:text-5xl">Plano {plan.name}</h1>
        <p className="mt-3 hidden max-w-[38ch] text-lg font-semibold text-muted md:block">
          {plan.description}
          {day && !paid ? " Deixe o cartão cadastrado e continue usando sem parar quando o período grátis acabar." : ""}
        </p>
      </div>

      <div className="grid gap-4 md:rounded-[2rem] md:bg-surface/80 md:p-7 md:shadow-(--shadow)">
        {offered.length > 1 ? (
          <div role="radiogroup" aria-label="Faixa do plano" className="grid gap-2">
            {offered.map((p) => (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={p.id === plan.id}
                onClick={() => setPlanId(p.id)}
                disabled={busy}
                className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border px-4 text-left font-bold ${p.id === plan.id ? "border-primary bg-soft" : "border-line"}`}
              >
                <span>{p.name}</span>
                <span className="text-sm text-muted">{formatBRL(monthlyEquivalentCents(p, interval))}/mês</span>
              </button>
            ))}
          </div>
        ) : null}

        <Abas
          papel="radiogroup"
          label="Cobrança"
          value={interval}
          antes="grid grid-cols-2 gap-1 rounded-full bg-soft p-1"
          className="grid grid-cols-2"
        >
          {(["month", "year"] as const).map((i) => (
            <Aba
              key={i}
              on={interval === i}
              role="radio"
              aria-checked={interval === i}
              onClick={() => setInterval(i)}
              disabled={busy}
              antes={`min-h-11 rounded-full px-3 text-sm font-bold ${interval === i ? "bg-primary text-on-primary shadow-sm" : "text-muted"}`}
              className="px-3 text-sm"
            >
              {i === "month" ? "Mensal" : "Anual, −2 meses"}
            </Aba>
          ))}
        </Abas>

        {AUTO_AGENDA_AVAILABLE ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-3">
            <span className="min-w-0">
              <span className="block font-bold">Agenda automática</span>
              <span className="block text-sm font-semibold text-muted">
                + {formatBRL(autoAgendaPriceCents(plan.id, interval))}/{interval === "year" ? "ano" : "mês"}. A IA agenda e remarca sozinha.
              </span>
            </span>
            <Switch checked={autoAgenda} onChange={setAutoAgenda} label="Agenda automática" disabled={busy} />
          </div>
        ) : null}

        <div className="text-center">
          <p className="text-5xl font-bold tabular-nums text-primary-text">
            {formatBRL(perMonth)}
            <span className="text-lg text-muted">/mês</span>
          </p>
          <p className="min-h-5 text-sm font-semibold text-muted">{interval === "year" ? `${formatBRL(total)} por ano` : ""}</p>
        </div>

        {paid ? (
          <p className="text-center text-sm font-bold">
            {paidApproved ? "Seu plano atual está pago até" : "Você pode usar até"} {paid}.
          </p>
        ) : null}

        <dl className="rounded-3xl bg-surface px-5 py-1 shadow-(--card-shadow)">
          {day ? (
            <Row label="Hoje">
              <span className="text-ok">{formatBRL(0)}</span>
            </Row>
          ) : null}
          <Row label={day ? `Primeira cobrança em ${day}` : "Primeira cobrança hoje"}>{formatBRL(total)}</Row>
        </dl>

        {warning ? <p className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-bold">{warning}</p> : null}

        {payerEmail === null ? (
          <BotaoLink acao href={loginHref({ planId: plan.id, interval, autoAgenda })} className={primary}>
            Criar conta ou entrar
          </BotaoLink>
        ) : (
          <>
            <div className="grid gap-1.5">
              <label className="grid gap-1.5 text-sm font-bold">
                E-mail da sua conta Mercado Pago
                <input
                  type="email"
                  aria-describedby={emailHelpId}
                  inputMode="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  disabled={busy}
                  className="min-h-13 w-full min-w-0 rounded-full border border-line bg-surface px-5 text-base font-semibold"
                />
              </label>
              <p id={emailHelpId} className="px-5 text-xs font-semibold text-muted">
                Use o mesmo e-mail com que você entra no Mercado Pago. Se for diferente, ele pode recusar o cartão.
              </p>
            </div>
            <Botao acao type="button" onClick={() => void subscribe()} disabled={busy} className={primary}>
              {busy ? (
                <>
                  <Spinner /> Abrindo o Mercado Pago…
                </>
              ) : day ? (
                "Cadastrar cartão"
              ) : (
                "Pagar com cartão"
              )}
            </Botao>
          </>
        )}
        <p className="text-center text-xs font-semibold text-muted">
          {day ? "Hoje você não paga nada." : "Você paga na página do Mercado Pago."} Cancele quando quiser.
        </p>
      </div>
    </div>
  );
}
