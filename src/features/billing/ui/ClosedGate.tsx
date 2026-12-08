"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";

export const CLOSED_PATH = "/conta-encerrada";

/**
 * Conta encerrada: qualquer tela do app leva para a "Conta encerrada". Fica em componente de cliente porque o layout
 * não sabe em que caminho está; assim a própria página de destino não entra em loop de redirecionamento.
 */
export function ClosedGate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const onClosedPage = path === CLOSED_PATH;
  useEffect(() => {
    if (!onClosedPage) router.replace(CLOSED_PATH);
  }, [onClosedPage, router]);
  return onClosedPage ? <>{children}</> : null;
}
