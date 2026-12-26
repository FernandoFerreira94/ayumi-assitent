"use client";

import Link from "next/link";
import { IconTile } from "@/components/ui/Icon";
import { BotaoLink } from "@/components/ui/Botao";
import { DeleteAccountSheet } from "@/features/salon/DeleteAccountSheet";
import { ExportDataButton } from "@/features/salon/ExportDataButton";
import { canBuy } from "../buyable";
import { getPlan } from "../plans";
import { payHref } from "../site-choice";
import type { PlanView } from "../view";
import { primary } from "./pay-shared";
import { fmtPlanDay } from "./status-line";

/** /assinar já marcada com o plano que a pessoa tinha; se a conta não pode mais pagá-lo, sem escolha. */
export function previousPlanHref(view: PlanView): string {
  const plan = view.planId ? getPlan(view.planId) : null;
  if (!plan || !canBuy(plan, view.accountPlan)) return payHref();
  return payHref({ planId: plan.id, interval: view.interval ?? "month", autoAgenda: view.autoAgenda });
}

/** Quando cobra quem volta a assinar. `chargeOn` vem de `chargeDay` (a conta de /assinar); null = hoje. */
export function resubscribeNote(chargeOn: string | null): string {
  return chargeOn ? `Se assinar agora, a cobrança só começa em ${chargeOn}.` : "Ao assinar, a cobrança é feita hoje.";
}

function Line({ children }: { children: React.ReactNode }) {
  return <div className="border-b border-line py-1 last:border-0">{children}</div>;
}

/**
 * "Só consulta": a conta cancelou, o período pago acabou e ela fica 90 dias só para ver, exportar, apagar ou reativar.
 * Cartão do Plano em Ajustes, como na prancha "Cancelou · 90 dias só consulta"; pagar é em /assinar.
 */
export function ReadOnlyCard({
  view,
  checkoutOpen = false,
  chargeOn = null,
}: {
  view: PlanView;
  checkoutOpen?: boolean;
  chargeOn?: string | null;
}) {
  const until = view.readOnlyUntil ? fmtPlanDay(view.readOnlyUntil) : null;
  const fromTrial = view.readOnlyReason === "trial";
  const back = fromTrial ? "assinar" : "reativar";

  return (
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
          {checkoutOpen ? (
            <>
              <p className="text-center text-sm font-semibold text-muted">{resubscribeNote(chargeOn)}</p>
              <Link href={previousPlanHref(view)} className={primary}>
                {fromTrial ? "Assinar" : "Reativar"}
              </Link>
            </>
          ) : null}
          <BotaoLink href="/agenda" className="btn-glass flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold">
            Ver minha agenda
          </BotaoLink>
        </div>
      </section>
  );
}
