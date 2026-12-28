"use client";

import { useCallback, useEffect, useState } from "react";
import { messageFor, type ActionResult } from "@/lib/errors";
import { orOffline } from "@/lib/or-offline";

/**
 * Carrega o resumo da conferência. `ler` nulo = tela fechada. Precisa ter identidade estável (useCallback): cada
 * função nova é uma leitura nova. Resposta que chega depois de fechar ou de uma leitura mais nova é ignorada.
 */
export function useConferencia<T>(
  ler: (() => Promise<ActionResult<T>>) | null,
): { estado: "loading" | "error" | "ready"; dados: T | null; erro?: string; recarregar: () => void } {
  const [vez, setVez] = useState(0);
  const [lido, setLido] = useState<{ ler: typeof ler; vez: number; res: ActionResult<T> } | null>(null);
  useEffect(() => {
    if (!ler) return;
    let viva = true;
    void orOffline(ler()).then((res) => {
      if (viva) setLido({ ler, vez, res });
    });
    return () => {
      viva = false;
    };
  }, [ler, vez]);
  const recarregar = useCallback(() => setVez((n) => n + 1), []);

  const res = ler && lido?.ler === ler && lido.vez === vez ? lido.res : null;
  if (!res) return { estado: "loading", dados: null, recarregar };
  if (!res.ok) return { estado: "error", dados: null, erro: messageFor(res.code), recarregar };
  return { estado: "ready", dados: res.data, recarregar };
}
