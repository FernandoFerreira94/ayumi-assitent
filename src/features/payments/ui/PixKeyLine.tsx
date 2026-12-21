"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { pixKeyStatusAction } from "../actions";
import { PAYOUT_SETTINGS } from "./PayoutChip";

/**
 * Linha pequena embaixo de toda ação que manda cobrança com Pix ("Pedir sinal", "Cobrar sinal", "Receber o resto"):
 * diz se a chave está cadastrada; sem chave, atalho para Pagamentos. Nunca mostra a chave.
 */
export function PixKeyLine({ has }: { has: boolean }) {
  return (
    <p className="text-xs font-semibold text-muted">
      {has ? (
        "Chave Pix cadastrada"
      ) : (
        <>
          Sem chave Pix cadastrada ·{" "}
          <Link href={PAYOUT_SETTINGS} className="font-bold text-primary-text underline underline-offset-2">
            Cadastrar
          </Link>
        </>
      )}
    </p>
  );
}

/** Mesma linha para quem não tem o dado à mão (cartão): busca ao montar e some enquanto carrega ou se falhar. */
export function PixKeyLineFor({ appointmentId }: { appointmentId: string }) {
  const [has, setHas] = useState<boolean | null>(null);
  useEffect(() => {
    let gone = false;
    pixKeyStatusAction(appointmentId)
      .then((r) => !gone && setHas(r ? r.has : null))
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [appointmentId]);
  return has === null ? null : <PixKeyLine has={has} />;
}
