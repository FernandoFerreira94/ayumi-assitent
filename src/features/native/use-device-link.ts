"use client";

import { useEffect } from "react";
import type { ActionResult } from "@/lib/errors";
import { syncWidget, type WidgetPlugin } from "./widget-core";

// Fila do módulo: duas sincronias ao mesmo tempo emitiriam duas chaves, e só 3 por login sobrevivem
let queue: Promise<void> = Promise.resolve();

/**
 * Liga o aparelho (widget ou Siri) à conta que está aberta. Confere de novo ao voltar para a frente: depois de um 401 o
 * aparelho apaga a chave e manda abrir o app, e o celular só retoma o app suspenso, sem montar nada de novo.
 * `plugin` e `issue` são funções de módulo (não mudam entre desenhos).
 */
export function useDeviceLink(
  plugin: () => WidgetPlugin | null,
  owner: string,
  issue: () => Promise<ActionResult<{ token: string }>>,
): void {
  useEffect(() => {
    const p = plugin();
    if (!p) return;
    const sync = () => {
      queue = queue.then(() => syncWidget(p, owner, location.origin, issue));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [plugin, owner, issue]);
}
