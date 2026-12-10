"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { payoutAction } from "../actions";
import { payoutLabel, payoutNeedsSetup, type Payout } from "../payout";

export const PAYOUT_SETTINGS = "/pagamentos?aba=configurar";

// Uma busca serve todos os chips abertos ao mesmo tempo; vale 20 s (mudou em Pagamentos, a próxima abertura já vê)
let cache: { at: number; p: Promise<Payout | null> } | null = null;
const loadPayout = () => {
  if (!cache || Date.now() - cache.at > 20_000) cache = { at: Date.now(), p: payoutAction().catch(() => null) };
  return cache.p;
};

/** Forma de receber do estabelecimento (null enquanto carrega ou se a busca falhar). */
export function usePayout(skip = false): Payout | null {
  const [p, setP] = useState<Payout | null>(null);
  useEffect(() => {
    if (skip) return;
    let gone = false;
    void loadPayout().then((v) => !gone && setP(v));
    return () => {
      gone = true;
    };
  }, [skip]);
  return p;
}

/**
 * Por onde o dinheiro entra, em toda tela que pede sinal ou pagamento por link: "Recebe pelo Mercado Pago" ou
 * "Recebe na sua chave Pix · final 1234". Sem nada configurado (ou com o Mercado Pago caído) vira aviso com
 * atalho para Pagamentos. `payout` pronto evita a busca (a folha de agendar já tem os dados).
 */
export function PayoutChip({
  payout,
  onSoft = false,
  className = "",
}: {
  payout?: Payout | null;
  /** Dentro de um bloco bg-soft: o chip usa o fundo branco para não sumir */
  onSoft?: boolean;
  className?: string;
}) {
  const fetched = usePayout(payout !== undefined);
  const p = payout === undefined ? fetched : payout;
  return p ? <PayoutChipView p={p} onSoft={onSoft} className={className} /> : null;
}

/** Só o desenho (sem busca), para teste e para quem já tem a forma de receber. */
export function PayoutChipView({ p, onSoft = false, className = "" }: { p: Payout; onSoft?: boolean; className?: string }) {
  const warn = payoutNeedsSetup(p);
  return (
    <p
      role={warn ? "alert" : undefined}
      className={`flex w-fit max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-full px-3 py-1 text-sm font-bold ${
        warn ? "bg-wait-bg text-wait" : onSoft ? "bg-surface text-fg" : "bg-soft text-fg"
      } ${className}`}
    >
      <Icon name={warn ? "alert" : p.kind === "pix" ? "pix" : "wallet"} size={16} />
      <span className="min-w-0">{payoutLabel(p)}</span>
      {warn ? (
        <Link href={PAYOUT_SETTINGS} className="underline underline-offset-2">
          {p.kind === "none" ? "Cadastrar" : "Conectar"}
        </Link>
      ) : null}
    </p>
  );
}
