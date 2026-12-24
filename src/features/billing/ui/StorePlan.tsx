"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";
import { ExportDataButton } from "@/features/salon/ExportDataButton";
import { setFreePlanAction } from "../free-plan-action";
import type { PlanView } from "../view";
import { CancelFlow } from "./CancelFlow";
import { Includes, INCLUDES, TeamTooBig } from "./PlanDetailSheet";
import { Spinner } from "./PlanSheetShell";
import { fmtPlanDate, storePlanBadge } from "./status-line";

/** A lista de Meu plano cita o Mercado Pago; no app do iPhone o item sai sem o nome. */
const storeItems = (items: string[]) => items.map((t) => t.replace(" pelo seu Mercado Pago", " das clientes"));

/**
 * Meu plano no app da loja em iPhone e iPad: o plano, a situação e o que inclui. Sem preço, período, assinar ou link
 * de pagamento (diretrizes 3.1.1 e 3.1.3 da Apple). Seguem cancelar, exportar, apagar e a troca grátis sem cobrança.
 */
export function StorePlan({ view }: { view: PlanView }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [team, setTeam] = useState<number | null>(null);
  const [cancel, setCancel] = useState(false);
  // Cada abertura recomeça o cancelar na etapa 1
  const [cancelRun, setCancelRun] = useState(0);
  const emp = view.accountPlan === "empresa";
  const badge = storePlanBadge(view);
  const endsAt = view.currentPeriodEnd ?? view.nextPaymentAt;
  const ending = view.cancelAtPeriodEnd || view.state === "canceled";
  const other = emp ? "individual" : "empresa";
  const otherName = emp ? "Individual" : "Empresa";

  async function switchPlan() {
    if (busy) return;
    setBusy(true);
    try {
      const r = await setFreePlanAction({ kind: other });
      if (!r.ok) {
        if (r.code === "BILLING_SEATS_EXCEED") setTeam(Number(r.field) || 2);
        else notify.error(r.code, () => void switchPlan());
        return;
      }
      notify.success(`Agora você está no ${otherName}`);
      router.refresh();
    } catch {
      notify.error("NETWORK", () => void switchPlan());
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-3">
      <section aria-label="Seu plano agora" className="glass grid gap-4 rounded-[1.4rem] p-4">
        <div className="grid gap-1">
          <span className="text-sm font-semibold text-muted">Seu plano</span>
          <span className="flex items-center justify-between gap-3">
            <b className="text-2xl">{emp ? "Empresa" : "Individual"}</b>
            <span
              className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${badge.tone === "ok" ? "bg-ok-bg text-ok" : "bg-wait-bg text-wait"}`}
            >
              {badge.text}
            </span>
          </span>
        </div>

        <Includes items={storeItems(INCLUDES[view.accountPlan])} />

        {ending && view.state !== "read_only" && endsAt ? (
          <p className="rounded-2xl bg-soft px-4 py-3 text-sm font-semibold">
            Você continua usando até <strong>{fmtPlanDate(endsAt)}</strong>. Nada é apagado.
          </p>
        ) : null}

        {view.state === "read_only" ? (
          <>
            <p className="text-sm font-semibold">Você ainda consegue ver a agenda e os clientes.</p>
            <div className="rounded-2xl bg-soft px-3">
              <div className="border-b border-line py-1">
                <ExportDataButton variant="row" />
              </div>
              <div className="py-1">
                <DeleteAccountSheet variant="row" />
              </div>
            </div>
            <Link href="/agenda" className="btn-glass flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold">
              Ver minha agenda
            </Link>
          </>
        ) : null}

        {view.state === "off" || view.state === "courtesy" ? (
          <>
            {team ? (
              <TeamTooBig team={team} />
            ) : (
              <>
                {emp ? <p className="text-sm font-semibold text-muted">O Individual é para uma profissional só.</p> : null}
                <button
                  type="button"
                  onClick={() => void switchPlan()}
                  disabled={busy}
                  className="btn-glass flex min-h-12 items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70"
                >
                  {busy ? (
                    <>
                      <Spinner /> Mudando…
                    </>
                  ) : (
                    `Mudar para ${otherName}`
                  )}
                </button>
              </>
            )}
          </>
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
      </section>
      <CancelFlow
        key={cancelRun}
        open={cancel}
        onOpenChange={setCancel}
        currentPeriodEnd={view.currentPeriodEnd}
        nextPaymentAt={view.nextPaymentAt}
        offerUsed={view.retentionOfferUsed}
        // O fluxo já atualiza a tela; o cartão "Que bom que você ficou" mostra preço e fica de fora
        onStayed={() => notify.success("Seus 14 dias grátis já começaram")}
      />
    </div>
  );
}
