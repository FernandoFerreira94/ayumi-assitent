"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { syncMySubscriptionAction } from "../actions";
import type { PlanView } from "../view";

const EVERY_MS = 4000;
const GIVE_UP_MS = 60_000;

/**
 * Na volta do Mercado Pago (`poll`) relê a assinatura a cada 4 s por até 60 s, sem esperar o aviso do MP (em "só
 * consulta" a pendente aparece como read_only até ativar). Quando ela deixa de ser pendente, atualiza a tela e
 * devolve o estado em `settled`. Depois do prazo (`gaveUp`) só o aviso resolve. `holdMs` segura a troca de tela
 * quando ativa, para dar tempo de ver as etapas completas.
 */
export function useSubscriptionPoll(poll: boolean, holdMs = 0) {
  const router = useRouter();
  const [gaveUp, setGaveUp] = useState(false);
  const [settled, setSettled] = useState<PlanView["state"] | null>(null);

  useEffect(() => {
    if (!poll) return;
    let stopped = false;
    let busy = false;
    let hold: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const tick = setInterval(async () => {
      if (stopped) return;
      // Antes do `busy`: uma consulta travada não segura o prazo. Se ela ainda responder, vale
      if (Date.now() - started >= GIVE_UP_MS) {
        clearInterval(tick);
        setGaveUp(true);
        return;
      }
      if (busy) return;
      busy = true;
      try {
        const r = await syncMySubscriptionAction();
        if (!stopped && r.ok && r.data.state !== "pending" && r.data.state !== "read_only") {
          stopped = true;
          clearInterval(tick);
          setSettled(r.data.state);
          if (r.data.state === "active" && holdMs > 0) hold = setTimeout(() => router.refresh(), holdMs);
          else router.refresh();
        }
      } catch {
        // Próxima rodada tenta de novo
      } finally {
        busy = false;
      }
    }, EVERY_MS);
    return () => {
      stopped = true;
      clearInterval(tick);
      clearTimeout(hold);
    };
  }, [poll, holdMs, router]);

  return { gaveUp, settled };
}
