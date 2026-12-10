"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/lib/dates";
import { startSubscriptionAction } from "../actions";
import {
  AUTO_AGENDA_AVAILABLE,
  autoAgendaPriceCents,
  monthlyEquivalentCents,
  PLANS,
  priceCents,
  type BillingInterval,
  type Plan,
} from "../plans";
import type { SiteChoice } from "../site-choice";
import { PlanSheetShell, Spinner } from "./PlanSheetShell";

/** Total da assinatura como o servidor vai cobrar: faixa mais Agenda automática (sempre do plans.json). */
export function totalCents(plan: Plan, interval: BillingInterval, autoAgenda: boolean): number {
  return priceCents(plan, interval) + (autoAgenda ? autoAgendaPriceCents(plan.id, interval) : 0);
}

const SELLABLE = PLANS.filter((p) => p.sellable);

/** Escolher a faixa, Mensal/Anual e Agenda automática, e seguir para o Mercado Pago. O valor final é recalculado no servidor. */
export function PlanSheet({
  open,
  onOpenChange,
  defaultPayerEmail,
  initial,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultPayerEmail: string;
  /** Escolha que veio do site: a folha abre já marcada com ela. */
  initial?: SiteChoice | null;
}) {
  const [planId, setPlanId] = useState<Plan["id"]>(initial?.planId ?? SELLABLE[0]?.id ?? "individual");
  const [interval, setInterval] = useState<BillingInterval>(initial?.interval ?? "month");
  const [autoAgenda, setAutoAgenda] = useState(initial?.autoAgenda ?? false);
  const [email, setEmail] = useState(defaultPayerEmail);
  const [busy, setBusy] = useState(false);

  const plan = SELLABLE.find((p) => p.id === planId) ?? SELLABLE[0];
  if (!plan) return null;
  const total = totalCents(plan, interval, autoAgenda);
  const perMonth = interval === "year" ? Math.round(total / 12) : total;
  const yearSaving = interval === "year" ? 2 : 0;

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
    <PlanSheetShell
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      title="Escolha seu plano"
      description={`${plan.name} · ${plan.description.replace(/\.$/, "").toLowerCase()}`}
    >
      <div className="grid gap-4 pb-2">
        <div role="radiogroup" aria-label="Faixa do plano" className="grid gap-2">
          {SELLABLE.map((p) => {
            const on = p.id === plan.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPlanId(p.id)}
                className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border px-4 text-left font-bold ${on ? "border-primary bg-soft" : "border-line"}`}
              >
                <span>{p.name}</span>
                <span className="text-sm text-muted">{formatBRL(monthlyEquivalentCents(p, interval))}/mês</span>
              </button>
            );
          })}
        </div>

        <div role="radiogroup" aria-label="Cobrança" className="grid grid-cols-2 gap-1 rounded-full bg-soft p-1">
          {(["month", "year"] as const).map((i) => (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={interval === i}
              onClick={() => setInterval(i)}
              className={`min-h-11 rounded-full px-3 text-sm font-bold ${interval === i ? "bg-primary text-on-primary shadow-sm" : "text-muted"}`}
            >
              {i === "month" ? "Mensal" : "Anual"}
              {i === "year" ? <span className="ml-1.5 text-xs font-bold">−2 meses</span> : null}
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
          <p data-testid="plan-total" className="text-3xl font-bold text-primary-text">
            {formatBRL(perMonth)}
            <span className="text-base font-bold text-muted">/mês</span>
          </p>
          {interval === "year" ? (
            <p data-testid="plan-note" className="text-sm font-semibold text-muted">
              {formatBRL(total)} por ano · {yearSaving} meses grátis
            </p>
          ) : null}
        </div>

        <label className="grid gap-1 text-sm font-bold">
          E-mail da sua conta Mercado Pago
          <input
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={busy}
            className="min-h-13 w-full min-w-0 rounded-full border px-5 text-base font-semibold"
          />
        </label>

        <button
          type="button"
          onClick={() => void subscribe()}
          disabled={busy}
          className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
        >
          {busy ? (
            <>
              <Spinner /> Abrindo o Mercado Pago…
            </>
          ) : (
            "Assinar com Mercado Pago"
          )}
        </button>
        <p className="text-center text-xs font-semibold text-muted">
          Você paga na página do Mercado Pago e volta para cá. Cancele quando quiser.
        </p>
      </div>
    </PlanSheetShell>
  );
}
