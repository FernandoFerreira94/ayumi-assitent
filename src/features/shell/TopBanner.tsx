"use client";

import Link from "next/link";
import { useIosStoreApp } from "@/features/install/useNativeShell";

/** Faixa de cima do app: uma frase e um link para Ajustes > Plano. Base do aviso de só consulta e do de teste grátis. */
export function TopBanner({ text, cta, iosStore }: { text: string; cta: string | null; iosStore?: boolean }) {
  // No app do iPhone o link não convida a assinar nem a reativar
  const ios = useIosStoreApp(iosStore);
  return (
    <div
      role="status"
      className="mx-3 mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-soft px-4 py-2 text-sm font-bold md:mx-0 md:mt-0"
    >
      <span>{text}</span>
      {cta ? (
        <Link href="/ajustes/plano" className="text-primary-text underline-offset-2 hover:underline">
          {ios ? "Ver plano" : cta}
        </Link>
      ) : null}
    </div>
  );
}
