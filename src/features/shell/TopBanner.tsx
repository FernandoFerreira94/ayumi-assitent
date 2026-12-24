"use client";

import Link from "next/link";
import { useNativeShell, useSettled } from "@/features/install/useNativeShell";

/** Faixa de cima do app: uma frase e um link para o plano. Base do aviso de só consulta e do de teste grátis. */
export function TopBanner({ text, cta, iosStore }: { text: string; cta: string | null; iosStore?: boolean }) {
  // No app da loja nada convida a pagar. Para pagar, só o navegador, e só depois de saber que é ele
  const native = useNativeShell(iosStore);
  const pay = useSettled() && !native;
  return (
    <div
      role="status"
      className="mx-3 mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-soft px-4 py-2 text-sm font-bold md:mx-0 md:mt-0"
    >
      <span>{text}</span>
      {cta ? (
        <Link href={pay ? "/assinar" : "/ajustes/plano"} className="text-primary-text underline-offset-2 hover:underline">
          {native ? "Ver plano" : cta}
        </Link>
      ) : null}
    </div>
  );
}
