"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { syncMySubscriptionAction } from "../actions";
import { Spinner } from "./PlanSheetShell";

const EVERY_MS = 4000;
const GIVE_UP_MS = 60_000;

/**
 * "Confirmando o pagamento…". Na volta do Mercado Pago (`poll`) relê a assinatura a cada 4 s por até 60 s,
 * sem esperar o aviso do MP (em "só consulta" a pendente aparece como read_only até ativar); quando ela deixa de ser pendente, atualiza a tela. Depois disso só o aviso resolve.
 */
export function PlanConfirming({ poll }: { poll: boolean }) {
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);

  useEffect(() => {
    if (!poll) return;
    let stopped = false;
    let busy = false;
    const started = Date.now();
    const tick = setInterval(async () => {
      if (stopped || busy) return;
      if (Date.now() - started >= GIVE_UP_MS) {
        stopped = true;
        clearInterval(tick);
        setGaveUp(true);
        return;
      }
      busy = true;
      try {
        const r = await syncMySubscriptionAction();
        if (!stopped && r.ok && r.data.state !== "pending" && r.data.state !== "read_only") {
          stopped = true;
          clearInterval(tick);
          router.refresh();
        }
      } catch {
        // Próxima rodada tenta de novo
      } finally {
        busy = false;
      }
    }, EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(tick);
    };
  }, [poll, router]);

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
