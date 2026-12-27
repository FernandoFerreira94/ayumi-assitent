import { IconTile } from "@/components/ui/Icon";
import { BotaoLink } from "@/components/ui/Botao";
import { formatBRL } from "@/lib/dates";
import type { PlanView } from "../view";
import { fmtPlanDate } from "./status-line";

/** "Que bom que você ficou!": depois de aceitar a proposta, com a nova data e os dois valores. */
export function StayedCard({ nextPaymentAt, offer }: { nextPaymentAt: string; offer: NonNullable<PlanView["offer"]> }) {
  const rows = [
    ["Próxima cobrança", fmtPlanDate(nextPaymentAt)],
    ["Valor dela", formatBRL(offer.discountedCents)],
    ["Depois dela", formatBRL(offer.fullCents)],
  ];
  return (
    <div className="grid gap-3" data-testid="stayed-card">
      <div className="flex items-center gap-3">
        <IconTile name="check" tint="green" />
        <span className="grid">
          <span className="text-lg font-bold">Que bom que você ficou!</span>
          <span className="text-sm font-semibold text-muted">Sua proposta já está valendo.</span>
        </span>
      </div>
      <dl>
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-3 border-b border-line py-2.5 last:border-0">
            <dt className="text-sm font-semibold text-muted">{label}</dt>
            <dd className="text-sm font-bold">{value}</dd>
          </div>
        ))}
      </dl>
      <BotaoLink href="/agenda" className="btn-tint flex min-h-13 items-center justify-center rounded-2xl px-5 font-bold">
        Voltar para a agenda
      </BotaoLink>
    </div>
  );
}
