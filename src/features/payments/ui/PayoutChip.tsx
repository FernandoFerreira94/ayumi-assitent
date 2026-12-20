"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/Icon";
import { payoutAction } from "../actions";
import { payoutLabel, payoutNeedsSetup, payoutNoticeForTeam, type PayoutFor } from "../payout";

export const PAYOUT_SETTINGS = "/pagamentos?aba=configurar";

// Uma busca serve todos os chips abertos ao mesmo tempo; vale 20 s (mudou em Pagamentos, a próxima abertura já vê)
let cache: { at: number; p: Promise<PayoutFor | null> } | null = null;
const loadPayout = () => {
  if (!cache || Date.now() - cache.at > 20_000) cache = { at: Date.now(), p: payoutAction().catch(() => null) };
  return cache.p;
};

export type PayoutState = {
  payout: PayoutFor | null;
  /** idle = não pediu a busca; loading = buscando; ready = veio; failed = a busca falhou */
  status: "idle" | "loading" | "ready" | "failed";
  /** Refaz a busca (depois de uma falha) */
  retry: () => void;
};

/** Forma de receber do estabelecimento, com o estado da busca (quem decide link precisa saber se falhou). */
export function usePayoutState(skip = false): PayoutState {
  const [res, setRes] = useState<{ p: PayoutFor | null } | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (skip) return;
    let gone = false;
    void loadPayout().then((v) => !gone && setRes({ p: v }));
    return () => {
      gone = true;
    };
  }, [skip, attempt]);
  const retry = () => {
    cache = null;
    setRes(null);
    setAttempt((n) => n + 1);
  };
  if (!res) return { payout: null, status: skip ? "idle" : "loading", retry };
  return { payout: res.p, status: res.p ? "ready" : "failed", retry };
}

/** Forma de receber do estabelecimento (null enquanto carrega ou se a busca falhar). */
export function usePayout(skip = false): PayoutFor | null {
  return usePayoutState(skip).payout;
}

/** Enquanto a forma de receber carrega (placeholder do chip) ou quando a busca falha (aviso curto). */
export function PayoutStatusLine({
  status,
  onRetry,
  className = "",
}: {
  status: PayoutState["status"];
  /** Com ele, a falha ganha o botão "Tentar de novo" */
  onRetry?: () => void;
  className?: string;
}) {
  if (status === "loading")
    return (
      <span
        role="status"
        aria-label="Conferindo por onde recebe"
        className={`block h-7 w-52 max-w-full animate-pulse rounded-full bg-soft ${className}`}
      />
    );
  if (status === "failed")
    return (
      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${className}`}>
        <p className="text-sm font-semibold text-muted">Não deu para conferir por onde recebe.</p>
        {onRetry ? (
          <button type="button" onClick={onRetry} className="text-sm font-bold underline underline-offset-2">
            Tentar de novo
          </button>
        ) : null}
      </div>
    );
  return null;
}

/**
 * Por onde o dinheiro entra, em toda tela que pede sinal ou pagamento por link: "Recebe pelo Mercado Pago" ou
 * "Recebe na sua chave Pix · final 1234". Sem nada configurado (ou com o Mercado Pago caído) vira aviso com
 * atalho para Pagamentos; para quem não configura (`canSetup: false`), só o recado. `payout` pronto evita a busca (a folha de agendar já tem os dados).
 */
export function PayoutChip({
  payout,
  onSoft = false,
  className = "",
}: {
  payout?: PayoutFor | null;
  /** Dentro de um bloco bg-soft: o chip usa o fundo branco para não sumir */
  onSoft?: boolean;
  className?: string;
}) {
  const fetched = usePayout(payout !== undefined);
  const p = payout === undefined ? fetched : payout;
  return p ? <PayoutChipView p={p} onSoft={onSoft} className={className} /> : null;
}

/** Só o desenho (sem busca), para teste e para quem já tem a forma de receber. */
export function PayoutChipView({
  p,
  onSoft = false,
  className = "",
}: {
  p: PayoutFor;
  onSoft?: boolean;
  className?: string;
}) {
  const warn = payoutNeedsSetup(p);
  // A profissional não abre Pagamentos: o aviso continua, sem o atalho
  const link = warn && p.canSetup !== false;
  return (
    <p
      role={warn ? "alert" : undefined}
      className={`flex w-fit max-w-full flex-wrap items-center gap-x-1.5 gap-y-0.5 rounded-full px-3 py-1 text-sm font-bold ${
        warn ? "bg-wait-bg text-wait" : onSoft ? "bg-surface text-fg" : "bg-soft text-fg"
      } ${className}`}
    >
      <Icon name={warn ? "alert" : p.kind === "pix" ? "pix" : "wallet"} size={16} />
      <span className="min-w-0">{warn && !link ? payoutNoticeForTeam(p) : payoutLabel(p)}</span>
      {link ? (
        <Link href={PAYOUT_SETTINGS} className="underline underline-offset-2">
          {p.kind === "none" ? "Cadastrar" : "Conectar"}
        </Link>
      ) : null}
    </p>
  );
}
