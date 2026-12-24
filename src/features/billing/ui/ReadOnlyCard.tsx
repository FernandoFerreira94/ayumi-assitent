"use client";

import Link from "next/link";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { IconTile } from "@/components/ui/Icon";
import { formatBRL } from "@/lib/dates";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";
import { ExportDataButton } from "@/features/salon/ExportDataButton";
import { startSubscriptionAction } from "../actions";
import { getPlan, PLANS, totalCents } from "../plans";
import type { PlanView } from "../view";
import { PlanSheet } from "./PlanSheet";
import { Spinner } from "./PlanSheetShell";
import { fmtPlanDay } from "./status-line";

/** O plano que a pessoa tinha (ou o primeiro à venda, se ele saiu de linha) e o texto do botão de reativar. */
function reactivation(view: PlanView) {
  const plan = (view.planId ? getPlan(view.planId) : null) ?? PLANS.find((p) => p.sellable) ?? null;
  const interval = view.interval ?? "month";
  const sellable = !!plan?.sellable;
  const total = plan ? totalCents(plan, interval, view.autoAgenda && sellable) : null;
  return { plan: sellable ? plan : null, interval, total };
}

function Line({ children }: { children: React.ReactNode }) {
  return <div className="border-b border-line py-1 last:border-0">{children}</div>;
}

/**
 * "Só consulta": a conta cancelou, o período pago acabou e ela fica 90 dias só para ver, exportar, apagar ou reativar.
 * Cartão do Plano em Ajustes, como na prancha "Cancelou · 90 dias só consulta"; ações em folha.
 */
export function ReadOnlyCard({ view }: { view: PlanView }) {
  const [choose, setChoose] = useState(false);
  const [busy, setBusy] = useState(false);
  const { plan, interval, total } = reactivation(view);
  const until = view.readOnlyUntil ? fmtPlanDay(view.readOnlyUntil) : null;
  const fromTrial = view.readOnlyReason === "trial";
  const back = fromTrial ? "assinar" : "reativar";

  async function reactivate() {
    if (busy || !plan) return;
    setBusy(true);
    try {
      const r = await startSubscriptionAction({
        planId: plan.id,
        interval,
        autoAgenda: view.autoAgenda,
        payerEmail: view.defaultPayerEmail,
      });
      if (!r.ok) {
        notify.error(r.code, () => void reactivate());
        setBusy(false);
        return;
      }
      // Segue ocupado: a página troca para a do Mercado Pago
      window.location.assign(r.data.url);
    } catch {
      notify.error("NETWORK", () => void reactivate());
      setBusy(false);
    }
  }

  return (
    <>
      <section aria-label="Plano" className="glass grid gap-4 rounded-[1.4rem] p-4" data-testid="read-only-card">
        <div className="flex items-center gap-3">
          <IconTile name="lock" tint="orange" />
          <p className="text-sm font-bold">
            {fromTrial ? (
              until ? (
                <>
                  Seu teste grátis acabou. A conta fica só para consulta até <strong>{until}</strong>. Assine até lá e
                  nada se perde.
                </>
              ) : (
                "Seu teste grátis acabou. A conta fica só para consulta. Assine e nada se perde."
              )
            ) : until ? (
              <>
                Sua conta está só para consulta até <strong>{until}</strong>. Reative até lá e nada se perde.
              </>
            ) : (
              "Sua conta está só para consulta. Reative e nada se perde."
            )}
          </p>
        </div>

        <div className="grid gap-1">
          <h2 className="px-1 text-xs font-bold uppercase tracking-wide text-muted">Sua conta</h2>
          <div className="rounded-2xl bg-soft px-3">
            <Line>
              <div className="flex min-h-14 items-center gap-3">
                <IconTile name="eye" tint="green" />
                <span className="grid flex-1">
                  <span className="font-bold">Ver agenda e clientes</span>
                  <span className="text-sm font-semibold text-muted">Você ainda consegue consultar</span>
                </span>
                <span className="text-sm font-bold text-success">Liberado</span>
              </div>
            </Line>
            <Line>
              <div className="flex min-h-14 items-center gap-3">
                <IconTile name="pause" tint="gray" />
                <span className="grid flex-1">
                  <span className="font-bold">Novos agendamentos e link de reservas</span>
                  <span className="text-sm font-semibold text-muted">Voltam quando {back}</span>
                </span>
                <span className="text-sm font-bold text-muted">Pausado</span>
              </div>
            </Line>
          </div>
        </div>

        <div className="grid gap-1">
          <h2 className="px-1 text-xs font-bold uppercase tracking-wide text-muted">Seus dados</h2>
          <div className="rounded-2xl bg-soft px-3">
            <Line>
              <ExportDataButton variant="row" />
            </Line>
            <Line>
              <DeleteAccountSheet variant="row" />
            </Line>
          </div>
        </div>

        <div className="grid gap-2">
          {plan && total != null ? (
            <button
              type="button"
              onClick={() => void reactivate()}
              disabled={busy}
              className="btn-tint flex min-h-13 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
            >
              {busy ? (
                <>
                  <Spinner /> Abrindo o Mercado Pago…
                </>
              ) : (
                `${fromTrial ? "Assinar" : "Reativar"} por ${formatBRL(total)} por ${interval === "year" ? "ano" : "mês"}`
              )}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setChoose(true)}
            disabled={busy}
            className={`min-h-12 rounded-2xl px-5 font-bold ${plan ? "text-primary-text" : "btn-tint"}`}
          >
            {plan ? "Escolher outro plano" : fromTrial ? "Assinar" : "Reativar"}
          </button>
          <Link href="/agenda" className="btn-glass flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold">
            Ver minha agenda
          </Link>
        </div>
      </section>
      <PlanSheet open={choose} onOpenChange={setChoose} defaultPayerEmail={view.defaultPayerEmail} />
    </>
  );
}
