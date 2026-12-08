"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { notify } from "@/components/feedback/toast";
import { cancelSubscriptionAction } from "../actions";
import { fmtPlanDate } from "./status-line";
import { PlanSheetShell, Spinner } from "./PlanSheetShell";

/** Pergunta antes de cancelar e diz até quando segue usando. Nada é apagado. */
export function CancelPlanSheet({
  open,
  onOpenChange,
  until,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Fim do período já pago (ISO). */
  until: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function cancel() {
    setBusy(true);
    try {
      const r = await cancelSubscriptionAction();
      if (!r.ok) {
        notify.error(r.code, () => void cancel());
        return;
      }
      notify.success("Assinatura cancelada");
      onOpenChange(false);
      router.refresh();
    } catch {
      notify.error("NETWORK", () => void cancel());
    } finally {
      setBusy(false);
    }
  }

  return (
    <PlanSheetShell
      open={open}
      onOpenChange={onOpenChange}
      busy={busy}
      title="Cancelar assinatura?"
      description={
        <>
          {until ? (
            <>
              Você continua usando até <strong>{fmtPlanDate(until)}</strong>.{" "}
            </>
          ) : null}
          Nada é apagado.
        </>
      }
    >
      <div className="grid gap-2 pb-2">
        <button
          type="button"
          onClick={() => void cancel()}
          disabled={busy}
          className="flex min-h-13 items-center justify-center gap-2 rounded-2xl bg-fail-bg px-5 font-bold text-fail disabled:opacity-70"
        >
          {busy ? (
            <>
              <Spinner /> Cancelando…
            </>
          ) : (
            "Cancelar assinatura"
          )}
        </button>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          disabled={busy}
          className="btn-glass min-h-13 rounded-2xl px-5 font-bold"
        >
          Manter meu plano
        </button>
      </div>
    </PlanSheetShell>
  );
}
