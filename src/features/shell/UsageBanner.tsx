"use client";

import { useNativeShell } from "@/features/install/useNativeShell";
import { PAUSED_TEXT } from "@/features/whatsapp/usage-text";
import type { UsageView } from "@/features/whatsapp/usage-view";
import { TopBanner } from "./TopBanner";

const BUY = "/ajustes/whatsapp?comprar=1";

/**
 * Faixa do saldo de mensagens, em todas as telas: 80% só para a dona; parado, para todos. No app da loja não há
 * convite para comprar, e o palpite do servidor pode errar, então o aparelho confere de novo.
 */
export function UsageBanner({ view, paysPlan }: { view: UsageView; paysPlan: boolean }) {
  const native = useNativeShell();
  const canBuy = view.canBuy && !native;

  if (view.paused)
    return (
      <TopBanner
        tone="stop"
        icon="message"
        vaga="uso"
        text={PAUSED_TEXT[view.paused]}
        cta={paysPlan && !native ? "Ver plano" : null}
        href="/ajustes/plano"
      />
    );
  if (view.level === "stop")
    return (
      <TopBanner
        tone="stop"
        icon="message"
        vaga="uso"
        text={
          canBuy
            ? "Suas mensagens pararam. Compre um pacote para voltar a enviar."
            : "Suas mensagens pararam. Elas voltam no dia 1º."
        }
        cta={canBuy ? "Comprar" : null}
        href={BUY}
      />
    );
  if (view.level === "warn" && paysPlan)
    return (
      <TopBanner
        tone="warn"
        icon="message"
        vaga="uso"
        text="Você já usou 80% das mensagens deste mês."
        cta={canBuy ? "Comprar" : null}
        href={BUY}
      />
    );
  return null;
}
