"use client";

import Link from "next/link";
import { useState } from "react";
import { Mascot } from "@/components/brand/Mascot";
import { notify } from "@/components/feedback/toast";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/lib/dates";
import { startSubscriptionAction } from "../actions";
import {
  AUTO_AGENDA_AVAILABLE,
  autoAgendaPriceCents,
  monthlyEquivalentCents,
  PLANS,
  totalCents,
  type BillingInterval,
  type Plan,
} from "../plans";
import { loginHref, type SiteChoice } from "../site-choice";
import { Spinner } from "./PlanSheetShell";

const SELLABLE = PLANS.filter((p) => p.sellable);

const primary = "btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-3 last:border-0">
      <dt className="font-semibold text-muted">{label}</dt>
      <dd className="whitespace-nowrap font-bold tabular-nums">{children}</dd>
    </div>
  );
}

/**
 * Preço, Mensal/Anual e o botão da vez. Com `payerEmail` cadastra o cartão no Mercado Pago; sem ele (visitante)
 * leva ao login com a escolha na URL. O valor cobrado é recalculado no servidor.
 */
export function PayForm({
  initial,
  chargeDay,
  payerEmail,
}: {
  initial: SiteChoice;
  /** Dia da primeira cobrança; null = cobra hoje. */
  chargeDay: string | null;
  payerEmail: string | null;
}) {
  const [planId, setPlanId] = useState<Plan["id"]>(initial.planId);
  const [interval, setInterval] = useState<BillingInterval>(initial.interval);
  const [autoAgenda, setAutoAgenda] = useState(initial.autoAgenda);
  const [email, setEmail] = useState(payerEmail ?? "");
  const [busy, setBusy] = useState(false);

  const plan = SELLABLE.find((p) => p.id === planId) ?? SELLABLE[0];
  if (!plan) return null;
  const total = totalCents(plan, interval, autoAgenda);
  const perMonth = interval === "year" ? Math.round(total / 12) : total;

  async function subscribe() {
    if (busy || !plan) return;
    setBusy(true);
    try {
      const r = await startSubscriptionAction({ planId: plan.id, interval, autoAgenda, payerEmail: email });
      if (!r.ok) {
        notify.error(r.code, () => void subscribe());
        setBusy(false);
        return;
      }
      // Segue ocupado: a página troca para a do Mercado Pago
      window.location.assign(r.data.url);
    } catch {
      notify.error("NETWORK", () => void subscribe());
      setBusy(false);
    }
  }

  return (
    <div className="my-auto grid gap-4 md:grid-cols-[1fr_420px] md:items-center md:gap-16">
      <div>
        <Mascot size={104} className="mb-5 hidden md:block" />
        <h1 className="text-balance text-3xl font-bold md:text-5xl">Plano {plan.name}</h1>
        <p className="mt-3 hidden max-w-[38ch] text-lg font-semibold text-muted md:block">
          {plan.description}
          {chargeDay ? " Deixe o cartão cadastrado e continue usando sem parar quando o período grátis acabar." : ""}
        </p>
      </div>

      <div className="grid gap-4 md:rounded-[2rem] md:bg-surface/80 md:p-7 md:shadow-(--shadow)">
        {SELLABLE.length > 1 ? (
          <div role="radiogroup" aria-label="Faixa do plano" className="grid gap-2">
            {SELLABLE.map((p) => (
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

        <div role="radiogroup" aria-label="Cobrança" className="grid grid-cols-2 gap-1 rounded-full bg-soft p-1">
          {(["month", "year"] as const).map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={interval === i}
              onClick={() => setInterval(i)}
              disabled={busy}
              className={`min-h-11 rounded-full px-3 text-sm font-bold ${interval === i ? "bg-primary text-on-primary shadow-sm" : "text-muted"}`}
            >
              {i === "month" ? "Mensal" : "Anual, −2 meses"}
            </button>
          ))}
        </div>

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

        <dl className="rounded-3xl bg-surface px-5 py-1 shadow-(--card-shadow)">
          {chargeDay ? (
            <Row label="Hoje">
              <span className="text-ok">{formatBRL(0)}</span>
            </Row>
          ) : null}
          <Row label={chargeDay ? `Primeira cobrança em ${chargeDay}` : "Primeira cobrança hoje"}>{formatBRL(total)}</Row>
        </dl>

        {payerEmail === null ? (
          <Link href={loginHref({ planId: plan.id, interval, autoAgenda })} className={primary}>
            Criar conta ou entrar
          </Link>
        ) : (
          <>
            <label className="grid gap-1.5 text-sm font-bold">
              E-mail da sua conta Mercado Pago
              <input
                type="email"
                inputMode="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
                className="min-h-13 w-full min-w-0 rounded-full border border-line bg-surface px-5 text-base font-semibold"
              />
            </label>
            <button type="button" onClick={() => void subscribe()} disabled={busy} className={primary}>
              {busy ? (
                <>
                  <Spinner /> Abrindo o Mercado Pago…
                </>
              ) : chargeDay ? (
                "Cadastrar cartão"
              ) : (
                "Pagar com cartão"
              )}
            </button>
          </>
        )}
        <p className="text-center text-xs font-semibold text-muted">
          {chargeDay ? "Hoje você não paga nada." : "Você paga na página do Mercado Pago."} Cancele quando quiser.
        </p>
      </div>
    </div>
  );
}
