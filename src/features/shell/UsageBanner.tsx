"use client";

import { useTranslations } from "next-intl";

import { useNativeShell } from "@/features/install/useNativeShell";
import type { UsageView } from "@/features/whatsapp/usage-view";
import { TopBanner } from "./TopBanner";

const BUY = "/ajustes/whatsapp?comprar=1";

/**
 * Faixa do saldo de mensagens, em todas as telas: 80% só para a dona; parado, para todos. No app da loja não há
 * convite para comprar, e o palpite do servidor pode errar, então o aparelho confere de novo.
 */
export function UsageBanner({ view, paysPlan }: { view: UsageView; paysPlan: boolean }) {
  const t = useTranslations("ui.faixa");
  const native = useNativeShell();
  const canBuy = view.canBuy && !native;

  if (view.paused)
    return (
      <TopBanner
        tone="stop"
        icon="message"
        vaga="uso"
        text={t(`pausado.${view.paused}`)}
        cta={paysPlan && !native ? t("verPlano") : null}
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
            ? t("pararamCompre")
            : t("pararamDia1")
        }
        cta={canBuy ? t("comprar") : null}
        href={BUY}
      />
    );
  if (view.level === "warn" && paysPlan)
    return (
      <TopBanner
        tone="warn"
        icon="message"
        vaga="uso"
        text={t("oitenta")}
        cta={canBuy ? t("comprar") : null}
        href={BUY}
      />
    );
  return null;
}
