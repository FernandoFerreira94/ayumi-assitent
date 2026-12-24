"use client";

import Link from "next/link";
import { MascotProgress } from "@/components/feedback/MascotProgress";
import { useSubscriptionPoll } from "./useSubscriptionPoll";

/** A volta do Mercado Pago em tela cheia, igual à espera do agendamento. Nada fica verde sem o servidor dizer. */
export function PayConfirming({ retryHref }: { retryHref: string }) {
  const { gaveUp, settled } = useSubscriptionPoll(true);
  // Deixar de ser pendente não basta: recusada ou cancelada não libera o plano (a tela atualizada explica)
  const confirmed = settled === "active";

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-2.5 text-center">
      <MascotProgress
        heading="h1"
        title={gaveUp ? "Ainda não confirmou" : "Confirmando…"}
        text={
          gaveUp
            ? "Pode fechar: o plano é liberado assim que o Mercado Pago confirmar."
            : "O Bubbly está cuidando de tudo."
        }
        steps={[
          { label: "Voltando do Mercado Pago", state: "done" },
          { label: "Conferindo o cadastro do cartão", state: confirmed ? "done" : gaveUp ? "wait" : "run" },
          { label: "Liberando seu plano", state: confirmed ? "done" : "wait" },
        ]}
      />
      <Link href={retryHref} className="mt-2 flex min-h-11 items-center justify-center font-bold text-primary-text">
        Não terminou o cadastro? Continuar
      </Link>
    </div>
  );
}
