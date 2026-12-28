"use client";

import { useCallback, useEffect, useRef } from "react";

/**
 * Devolve o foco ao botão que abriu uma folha sem gatilho próprio. `guardar` antes de abrir, `devolver` ao voltar.
 * O foco só volta depois do render: aberta, a folha segura o foco dentro dela.
 */
export function useDevolverFoco(aberta: boolean) {
  const abridor = useRef<HTMLElement | null>(null);
  const pendente = useRef(false);
  useEffect(() => {
    if (aberta || !pendente.current) return;
    pendente.current = false;
    abridor.current?.focus();
  }, [aberta]);
  return {
    guardar: useCallback(() => {
      abridor.current = document.activeElement as HTMLElement | null;
    }, []),
    devolver: useCallback(() => {
      pendente.current = true;
    }, []),
    /** A folha vai fechar: o botão pendente vai junto, e o foco é de quem a abriu */
    esquecer: useCallback(() => {
      pendente.current = false;
    }, []),
  };
}
