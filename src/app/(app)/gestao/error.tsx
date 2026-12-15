"use client";

import { useEffect } from "react";
import { ErrorState } from "@/components/feedback/ErrorState";
import { pageMainClass } from "@/components/ui/page-main";

/** Falha ao montar os números: a tela de erro do app, com a largura da Gestão (o menu continua). */
export default function GestaoError({ error, retry }: { error: Error & { digest?: string }; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <main className={`${pageMainClass(true)} pt-24`}>
      <ErrorState onRetry={retry} />
    </main>
  );
}
