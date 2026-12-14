import { fmtPlanDay } from "@/features/billing/ui/status-line";
import { TopBanner } from "./TopBanner";

/**
 * Faixa de cima enquanto a conta está só para consulta (90 dias depois de cancelar ou do fim do teste): diz até
 * quando e leva a Ajustes > Plano, onde ficam reativar/assinar, exportar e apagar. Só aparece com a cobrança ligada.
 */
export function ReadOnlyBanner({ until, cta = "Reativar" }: { until: Date | null; cta?: "Reativar" | "Assinar" }) {
  return (
    <TopBanner text={until ? `Conta só para consulta até ${fmtPlanDay(until)}.` : "Conta só para consulta."} cta={cta} />
  );
}
