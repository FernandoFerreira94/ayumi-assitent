import { fmtPlanDay } from "@/features/billing/ui/status-line";
import { TopBanner } from "./TopBanner";

/**
 * Faixa de cima enquanto a conta está só para consulta (90 dias depois de cancelar ou do fim do teste): diz até
 * quando e leva a /assinar (no app da loja, a Ajustes > Plano, onde ficam exportar e apagar). Só aparece com a cobrança ligada.
 * `cta` null (gerente e profissional): só o aviso, porque o plano é da dona.
 */
export function ReadOnlyBanner({
  until,
  cta = "Reativar",
  iosStore,
}: {
  until: Date | null;
  cta?: "Reativar" | "Assinar" | null;
  iosStore?: boolean;
}) {
  const text = until ? `Conta só para consulta até ${fmtPlanDay(until)}.` : "Conta só para consulta.";
  return <TopBanner text={text} cta={cta} icon="lock" iosStore={iosStore} />;
}
