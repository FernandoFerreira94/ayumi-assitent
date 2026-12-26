"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { Botao } from "@/components/ui/Botao";
import { Switch } from "@/components/ui/Switch";
import { formatBRL } from "@/lib/dates";
import { changePlanAction } from "../actions";
import { canBuy, leavesEmpresaWarning, type AccountPlan } from "../buyable";
import { AUTO_AGENDA_AVAILABLE, autoAgendaPriceCents, monthlyEquivalentCents, PLANS, totalCents, type BillingInterval, type Plan } from "../plans";
import { PlanSheetShell, Spinner } from "./PlanSheetShell";

/**
 * "Ajustar plano": trocar de faixa ou ligar/desligar a Agenda automática na assinatura vigente (mesma cobrança).
 * Parte do que já tem: trocar de faixa nunca desliga a Agenda sem a pessoa desmarcar. Subir vale na hora;
 * descer vale na próxima cobrança (o servidor decide).
 */
export function AdjustPlanSheet({
  open,
  onOpenChange,
  planId,
  interval,
  autoAgenda: currentAgenda,
  accountPlan,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  planId: Plan["id"];
  interval: BillingInterval;
  autoAgenda: boolean;
  accountPlan: AccountPlan;
}) {
  const router = useRouter();
  const [pick, setPick] = useState<Plan["id"]>(planId);
  const [agenda, setAgenda] = useState(currentAgenda);
  const [busy, setBusy] = useState(false);

  const offered = PLANS.filter((p) => canBuy(p, accountPlan));
  const plan = offered.find((p) => p.id === pick) ?? offered[0];
  if (!plan) return null;
  const total = totalCents(plan, interval, agenda);
  const unchanged = pick === planId && agenda === currentAgenda;
  const warning = leavesEmpresaWarning(accountPlan, plan.id);

  async function save() {
    if (busy || unchanged) return;
    setBusy(true);
    try {
      const r = await changePlanAction({ planId: pick, interval, autoAgenda: agenda });
      if (!r.ok) {
        notify.error(r.code, () => void save());
        return;
      }
      notify.success("Plano ajustado");
      onOpenChange(false);
      router.refresh();
    } catch {
      notify.error("NETWORK", () => void save());
    } finally {
      setBusy(false);
    }
  }

  return (
    <PlanSheetShell
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      title="Ajustar plano"
      description="Se o valor subir, vale na hora. Se descer, vale a partir da próxima cobrança."
    >
      <div className="grid gap-4 pb-2">
        <div role="radiogroup" aria-label="Faixa do plano" className="grid gap-2">
          {offered.map((p) => {
            const on = p.id === plan.id;
            return (
              <button
                key={p.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => setPick(p.id)}
                disabled={busy}
                className={`flex min-h-14 items-center justify-between gap-3 rounded-2xl border px-4 text-left font-bold ${on ? "border-primary bg-soft" : "border-line"}`}
              >
                <span>{p.name}</span>
                <span className="text-sm text-muted">{formatBRL(monthlyEquivalentCents(p, interval))}/mês</span>
              </button>
            );
          })}
        </div>

        {AUTO_AGENDA_AVAILABLE || currentAgenda ? (
          <div className="flex items-center justify-between gap-3 rounded-2xl bg-soft px-4 py-3">
            <span className="min-w-0">
              <span className="block font-bold">Agenda automática</span>
              <span className="block text-sm font-semibold text-muted">
                + {formatBRL(autoAgendaPriceCents(plan.id, interval))}/{interval === "year" ? "ano" : "mês"}. A IA agenda e remarca sozinha.
              </span>
            </span>
            <Switch checked={agenda} onChange={setAgenda} label="Agenda automática" disabled={busy} />
          </div>
        ) : null}

        <p data-testid="adjust-total" className="text-center text-3xl font-bold text-primary-text">
          {formatBRL(total)}
          <span className="text-base font-bold text-muted">/{interval === "year" ? "ano" : "mês"}</span>
        </p>

        {warning ? <p className="rounded-2xl bg-wait-bg px-4 py-3 text-sm font-bold">{warning}</p> : null}

        <Botao
          type="button"
          onClick={() => void save()}
          disabled={busy || unchanged}
          className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-60"
        >
          {busy ? (
            <>
              <Spinner /> Salvando…
            </>
          ) : (
            "Salvar ajuste"
          )}
        </Botao>
      </div>
    </PlanSheetShell>
  );
}
