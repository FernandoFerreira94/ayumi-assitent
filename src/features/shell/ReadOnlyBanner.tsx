import Link from "next/link";
import { fmtPlanDay } from "@/features/billing/ui/status-line";

/**
 * Faixa de cima enquanto a conta está só para consulta (90 dias depois de cancelar): diz até quando e leva a
 * Ajustes > Plano, onde ficam reativar, exportar e apagar. Só aparece com a cobrança ligada.
 */
export function ReadOnlyBanner({ until }: { until: Date | null }) {
  return (
    <div
      role="status"
      className="mx-3 mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-soft px-4 py-2 text-sm font-bold md:mx-0 md:mt-0"
    >
      <span>{until ? `Conta só para consulta até ${fmtPlanDay(until)}.` : "Conta só para consulta."}</span>
      <Link href="/ajustes/plano" className="text-primary-text underline-offset-2 hover:underline">
        Reativar
      </Link>
    </div>
  );
}
