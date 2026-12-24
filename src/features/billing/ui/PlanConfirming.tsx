"use client";

import { Spinner } from "./PlanSheetShell";
import { useSubscriptionPoll } from "./useSubscriptionPoll";

/** "Confirmando o pagamento…" num cartão, em Meu plano. A releitura é a de `useSubscriptionPoll`. */
export function PlanConfirming({ poll }: { poll: boolean }) {
  const { gaveUp } = useSubscriptionPoll(poll);

  return (
    <div role="status" className="flex items-center gap-3">
      <Spinner className="shrink-0" />
      <span className="grid">
        <span className="font-bold">Confirmando o pagamento…</span>
        <span className="text-sm font-semibold text-muted">
          {gaveUp
            ? "Pode fechar: avisamos quando confirmar."
            : "Leva alguns segundos. Pode fechar: avisamos quando confirmar."}
        </span>
      </span>
    </div>
  );
}
