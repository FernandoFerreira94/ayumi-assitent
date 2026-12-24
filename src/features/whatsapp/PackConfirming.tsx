"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { syncMyPacksAction } from "@/features/billing/pack-actions";
import { Spinner } from "@/features/billing/ui/PlanSheetShell";

const EVERY_MS = 4_000;
const LIMIT_MS = 60_000;

/**
 * Na volta do Mercado Pago: pergunta pelo pagamento até confirmar ou o tempo acabar. Depois limpa o endereço e
 * atualiza a tela; sem confirmação, o webhook e o worker ainda aplicam o saldo.
 */
export function PackConfirming() {
  const router = useRouter();
  const [state, setState] = useState<"asking" | "confirmed" | "pending">("asking");

  useEffect(() => {
    const started = Date.now();
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const ask = async () => {
      let confirmed = false;
      try {
        const r = await syncMyPacksAction();
        confirmed = r.ok && r.data.confirmed;
      } catch {
        // Sem rede: a próxima volta pergunta de novo
      }
      if (!alive) return;
      if (!confirmed && Date.now() - started < LIMIT_MS) {
        timer = setTimeout(() => void ask(), EVERY_MS);
        return;
      }
      setState(confirmed ? "confirmed" : "pending");
      window.history.replaceState(null, "", window.location.pathname);
      router.refresh();
    };
    void ask();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [router]);

  if (state === "confirmed") return null;
  return (
    <div role="status" className="glass flex items-center gap-3 rounded-[1.75rem] px-5 py-4 font-bold">
      {state === "asking" ? (
        <>
          <Spinner /> Confirmando o pagamento…
        </>
      ) : (
        "O pagamento ainda não foi confirmado. O saldo entra sozinho quando for."
      )}
    </div>
  );
}
