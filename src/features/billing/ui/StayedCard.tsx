import { IconTile } from "@/components/ui/Icon";
import { BotaoLink } from "@/components/ui/Botao";
import { formatBRL } from "@/lib/dates";
import { getPlan } from "../plans";
import type { PlanView } from "../view";
import { fmtPlanDay } from "./status-line";

/** "Que bom que você ficou!": depois de aceitar os 14 dias, com a nova data da cobrança. */
export function StayedCard({ view, nextPaymentAt }: { view: PlanView; nextPaymentAt: string }) {
  const plan = view.planId ? getPlan(view.planId) : null;
  const day = fmtPlanDay(nextPaymentAt);
  return (
    <div className="grid gap-3" data-testid="stayed-card">
      <div className="flex items-center gap-3">
        <IconTile name="check" tint="green" />
        <span className="grid">
          <span className="text-lg font-bold">Que bom que você ficou!</span>
          <span className="text-sm font-semibold text-muted">
            Seus 14 dias grátis já começaram. A próxima cobrança passou para <strong>{day}</strong>.
          </span>
        </span>
      </div>
      <dl>
        <div className="flex items-baseline justify-between gap-3 border-b border-line py-2.5">
          <dt className="text-sm font-semibold text-muted">Bubbly {plan?.name ?? "Plano"}</dt>
          <dd className="text-sm font-bold">Grátis até {day}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 py-2.5">
          <dt className="text-sm font-semibold text-muted">Depois</dt>
          <dd className="text-sm font-bold">
            {view.amountCents != null ? `${formatBRL(view.amountCents)} por ${view.interval === "year" ? "ano" : "mês"}` : "-"}
          </dd>
        </div>
      </dl>
      <BotaoLink href="/agenda" className="btn-tint flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold">
        Voltar para a agenda
      </BotaoLink>
    </div>
  );
}
