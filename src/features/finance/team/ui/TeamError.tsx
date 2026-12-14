"use client";

import { useRouter } from "next/navigation";
import { ErrorState } from "@/components/feedback/ErrorState";

export function TeamError() {
  const router = useRouter();
  return (
    <ErrorState
      title="Não deu para carregar os números"
      onRetry={() => router.refresh()}
      homeHref="/financeiro"
      homeLabel="Ver Despesas"
    />
  );
}
