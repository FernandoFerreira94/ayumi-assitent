import { Contador } from "@/components/ui/Contador";
import { formatBRL } from "@/lib/dates";
import type { GoalProgress } from "./goal";
import { GoalSheet } from "./GoalSheet";
import { GoalTube } from "./GoalTube";

/** "R$ 5.000" (sem centavos quando redondo): a meta é um número de cabeça, não de extrato. */
const reais = (c: number) => formatBRL(c).replace(/,00$/, "");
const MASKED = "R$ •••••";

/**
 * Barra fina da meta do mês: "65% de R$ 5.000" e o quanto falta. Sem meta (`goalCents` null) mostra só o
 * link discreto "Definir meta" quando `offer` está ligado (Financeiro); no Painel, sem meta, nada aparece.
 */
export function GoalBar({
  goalCents,
  progress,
  masked = false,
  offer = false,
}: {
  goalCents: number | null;
  progress: GoalProgress | null;
  masked?: boolean;
  offer?: boolean;
}) {
  if (goalCents === null || !progress) return offer ? <GoalSheet goalCents={null} /> : null;
  const money = (c: number) => (masked ? MASKED : reais(c));
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-2 text-xs font-bold text-muted">
        <span>
          {progress.reached ? "Meta de " : <><Contador value={progress.pct}>{progress.pct}</Contador>% de </>}
          <span data-money>{money(goalCents)}</span>
          {progress.reached ? " batida" : ""}
        </span>
        <GoalSheet goalCents={goalCents} />
      </div>
      <GoalTube pct={progress.pct} reached={progress.reached} />
      {progress.reached ? null : (
        <p className="truncate text-xs font-semibold text-muted">
          Faltam <span data-money>{money(progress.missingCents)}</span>
          {progress.visitsLeft === null
            ? null
            : ` · cerca de ${progress.visitsLeft} ${progress.visitsLeft === 1 ? "atendimento" : "atendimentos"}`}
        </p>
      )}
    </div>
  );
}
