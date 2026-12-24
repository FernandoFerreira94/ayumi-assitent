"use client";

import { useEffect, useState } from "react";
import { notify } from "@/components/feedback/toast";
import type { ActionResult } from "@/lib/errors";

/** Peças que a escolha do plano e "Seu plano" dividem na página /assinar. */

export const primary =
  "btn-tint flex min-h-13 w-full items-center justify-center gap-2 rounded-2xl px-5 font-bold disabled:opacity-70";

export function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-3 last:border-0">
      <dt className="font-semibold text-muted">{label}</dt>
      <dd className="whitespace-nowrap font-bold tabular-nums">{children}</dd>
    </div>
  );
}

type Refusal = Extract<ActionResult<unknown>, { ok: false }>;

/**
 * Pede o link ao servidor e vai para o Mercado Pago; `busy` segue ligado enquanto a página troca.
 * `mayOpen` falso segura o toque (a tela mudou e a pessoa precisa ver antes); `handled` trata uma recusa à parte.
 */
export function useCheckoutRedirect(
  open: () => Promise<ActionResult<{ url: string }>>,
  { mayOpen, handled }: { mayOpen?: () => boolean; handled?: (r: Refusal) => boolean } = {},
) {
  const [busy, setBusy] = useState(false);

  // Voltar pelo navegador restaura a página do cache: sem isso o botão ficaria preso em "Abrindo o Mercado Pago…"
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) setBusy(false);
    };
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  async function go() {
    if (busy || (mayOpen && !mayOpen())) return;
    setBusy(true);
    try {
      const r = await open();
      if (!r.ok) {
        if (!handled?.(r)) notify.error(r.code, () => void go());
        setBusy(false);
        return;
      }
      window.location.assign(r.data.url);
    } catch {
      notify.error("NETWORK", () => void go());
      setBusy(false);
    }
  }

  return { busy, go };
}
