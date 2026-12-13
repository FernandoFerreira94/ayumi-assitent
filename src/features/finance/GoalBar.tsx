import { formatBRL } from "@/lib/dates";
import type { GoalProgress } from "./goal";
import { GoalSheet } from "./GoalSheet";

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
          {progress.reached ? "Meta de " : `${progress.pct}% de `}
          <span data-money>{money(goalCents)}</span>
          {progress.reached ? " batida" : ""}
        </span>
        <GoalSheet goalCents={goalCents} />
      </div>
      <div
        role="progressbar"
        aria-label="Meta do mês"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={progress.pct}
        className="h-1.5 overflow-hidden rounded-full bg-soft"
      >
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${progress.pct}%`, background: progress.reached ? "var(--ok)" : "var(--primary)" }}
        />
      </div>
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
