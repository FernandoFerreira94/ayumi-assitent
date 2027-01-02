"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Botao } from "@/components/ui/Botao";
import { useFormStatus } from "react-dom";

type Props = {
  children: React.ReactNode;
  pendingLabel: string;
  /** Use fora de <form> (ou com ação otimista) para controlar o estado à mão. */
  pending?: boolean;
  className?: string;
  slowAfterMs?: number;
} & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "children">;

/** true depois de um tempo ocupado: hora de dizer que está demorando. */
export function useSlow(busy: boolean, slowAfterMs = 8000) {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const id = setTimeout(() => setSlow(true), slowAfterMs);
    return () => {
      clearTimeout(id);
      setSlow(false);
    };
  }, [busy, slowAfterMs]);
  return slow;
}

export function SubmitButton({ children, pendingLabel, pending, className = "", slowAfterMs = 8000, ...rest }: Props) {
  const t = useTranslations("comum");
  const status = useFormStatus();
  const busy = pending ?? status.pending;
  const slow = useSlow(busy, slowAfterMs);

  return (
    <div className="grid gap-1">
      <Botao
        {...rest}
        type={rest.type ?? "submit"}
        disabled={busy || rest.disabled}
        aria-busy={busy}
        className={`flex min-h-13 items-center justify-center gap-2 btn-tint rounded-2xl px-5 font-bold disabled:opacity-70 ${className}`}
      >
        {busy ? <span className="spin" aria-hidden="true" /> : null}
        <span>{busy ? pendingLabel : children}</span>
      </Botao>
      <p role="status" className="min-h-4 text-center text-xs text-muted">
        {busy && slow ? t("demorando") : ""}
      </p>
    </div>
  );
}
