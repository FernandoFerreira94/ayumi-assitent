"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useNativeShell } from "@/features/install/useNativeShell";
import { BuyPackSheet } from "./BuyPackSheet";
import { PackConfirming } from "./PackConfirming";
import { UsageCard } from "./UsageCard";
import type { UsageView } from "./usage-view";

/**
 * Cartão do saldo com a compra. `?comprar=1` (faixa do app) abre a folha e `?comprou=1` (volta do Mercado Pago)
 * confirma o pagamento. O app da loja não vende.
 */
export function UsageSection({ view, paysPlan }: { view: UsageView; paysPlan: boolean }) {
  const params = useSearchParams();
  const native = useNativeShell();
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const sells = view.canBuy && !native;
  const wantsBuy = params.get("comprar") === "1";
  // Plano atrasado não vende, mas quem pagou e voltou ainda vê a confirmação
  const cameBack = params.get("comprou") === "1" && paysPlan && !native;

  // Depende do parâmetro, não da montagem: a faixa leva aqui sem recarregar a tela
  useEffect(() => {
    if (!wantsBuy) return;
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o endereço é limpo acima; a folha fica aberta
    if (sells) setOpen(true);
  }, [wantsBuy, sells]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- o endereço é limpo depois; o aviso fica
    if (cameBack) setConfirming(true);
  }, [cameBack]);

  return (
    <>
      {confirming ? <PackConfirming /> : null}
      <UsageCard view={view} paysPlan={paysPlan} onBuy={() => setOpen(true)} />
      {sells ? <BuyPackSheet open={open} onClose={() => setOpen(false)} lastDay={view.newPackLastDay} /> : null}
    </>
  );
}
