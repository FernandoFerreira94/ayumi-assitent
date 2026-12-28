import Link from "next/link";
import { IconTile } from "@/components/ui/Icon";
import type { ExitPlan } from "@/features/billing/exit-rules";
import { fmtPlanDay } from "@/features/billing/ui/status-line";

/** O que acontece com o plano ao excluir a conta. Sem preço nem meio de pagamento: aparece também nos apps das lojas. */
export function DeletionPlanNotice({ plan, canCancelOnly }: { plan: ExitPlan; canCancelOnly: boolean }) {
  return (
    <section aria-label="Seu plano" className="mb-4 grid gap-2 rounded-2xl bg-soft p-4">
      <div className="flex items-center gap-3">
        <IconTile name="alert" tint="orange" />
        <h3 className="font-bold">Você tem um plano ativo</h3>
      </div>
      <ul className="grid gap-1 text-sm font-semibold">
        {plan.renews ? <li>A cobrança automática é cancelada junto.</li> : null}
        {plan.refund ? (
          <li>O pagamento ainda está no prazo de 7 dias para desistir: devolvemos o valor inteiro.</li>
        ) : plan.paidUntil ? (
          <li>
            Você perde os dias já pagos, até <strong>{fmtPlanDay(plan.paidUntil)}</strong>. Não há reembolso.
          </li>
        ) : null}
      </ul>
      {canCancelOnly && plan.renews ? (
        <Link href="/ajustes/plano" className="flex min-h-11 items-center text-sm font-bold text-primary-text">
          Prefiro só cancelar o plano
        </Link>
      ) : null}
    </section>
  );
}
