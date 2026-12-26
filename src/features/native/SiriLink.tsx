"use client";

import { useEffect } from "react";
import { linkSiri } from "@/features/siri/actions";
import { siriPlugin } from "./siri";
import { syncWidget } from "./widget-core";

// Fila do módulo: duas sincronias ao mesmo tempo emitiriam duas chaves, e só 3 por login sobrevivem
let queue: Promise<void> = Promise.resolve();

/**
 * Liga a Siri (iPhone) à conta que está aberta. Não desenha nada. Confere de novo ao voltar para a frente: depois de um
 * 401 a Siri apaga a chave e manda abrir o app, e o iOS só retoma o app suspenso, sem montar nada de novo.
 */
export function SiriLink({ owner }: { owner: string }) {
  useEffect(() => {
    const p = siriPlugin();
    if (!p) return;
    const sync = () => {
      queue = queue.then(() => syncWidget(p, owner, location.origin, linkSiri));
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    sync();
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [owner]);
  return null;
}
