"use client";

import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { BotaoLink } from "@/components/ui/Botao";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";
import { ExportDataButton } from "@/features/salon/ExportDataButton";
import type { PlanView } from "../view";
import { OFFER_PERCENT } from "../offer";
import { CancelFlow } from "./CancelFlow";
import { Includes, INCLUDES } from "./PlanDetailSheet";
import { fmtPlanDate, storePlanBadge } from "./status-line";

/** A lista de Meu plano cita o Mercado Pago; no app do iPhone o item sai sem o nome. */
const storeItems = (items: string[]) => items.map((t) => t.replace(" pelo seu Mercado Pago", " das clientes"));

/**
 * Meu plano no app da loja: o plano, a situação e o que inclui. Sem preço, período, assinar ou link de pagamento
 * (diretrizes 3.1.1 e 3.1.3 da Apple; no Android só a frase "Assine pelo nosso site."). Seguem cancelar, exportar e
 * apagar.
 */
export function StorePlan({ view, android = false }: { view: PlanView; android?: boolean }) {
  const [cancel, setCancel] = useState(false);
  // Cada abertura recomeça o cancelar do começo
  const [cancelRun, setCancelRun] = useState(0);
  const emp = view.accountPlan === "empresa";
  const badge = storePlanBadge(view);
  const endsAt = view.currentPeriodEnd ?? view.nextPaymentAt;
  const ending = view.cancelAtPeriodEnd || view.state === "canceled";
  // Há o que assinar: teste, sem plano, cadastro pela metade, cancelada ou só consulta
  const canSubscribe = ending || ["trial", "none", "pending", "read_only"].includes(view.state);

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
            <BotaoLink href="/agenda" className="btn-glass flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold">
              Ver minha agenda
            </BotaoLink>
          </>
        ) : null}

        {android && canSubscribe ? <p className="text-center text-sm font-bold">Assine pelo nosso site.</p> : null}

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
        offer={view.offer}
        store={android ? "android" : "ios"}
        // O fluxo já atualiza a tela; o cartão "Que bom que você ficou" mostra preço e fica de fora
        onStayed={() => notify.success(`Seu desconto de ${OFFER_PERCENT}% já está valendo`)}
      />
    </div>
  );
}
