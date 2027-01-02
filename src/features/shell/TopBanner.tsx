"use client";

import { useTranslations } from "next-intl";

import Link from "next/link";
import { BotaoLink } from "@/components/ui/Botao";
import { FaixaVidro } from "@/components/ui/FaixaVidro";
import { Icon, type IconName } from "@/components/ui/Icon";
import { useGlass } from "@/features/glass/useGlass";
import { useNativeShell, useSettled } from "@/features/install/useNativeShell";

type Tone = "info" | "warn" | "stop";

const PILL = "inline-flex min-h-11 items-center rounded-full bg-white px-3.5";
/** `icon`: o círculo do desenho na faixa de vidro, que não pinta a faixa inteira. */
const TONES: Record<Tone, { box: string; link: string; icon: string }> = {
  info: { box: "bg-soft", link: "text-primary-text underline-offset-2 hover:underline", icon: "bg-primary text-on-primary" },
  warn: { box: "bg-wait-bg text-wait", link: PILL, icon: "bg-wait-bg text-wait" },
  stop: { box: "bg-fail text-white", link: `${PILL} text-fail`, icon: "bg-fail text-white" },
};

/** Faixa de cima do app: uma frase e um link. Base do aviso de só consulta, do teste grátis e do saldo de mensagens. */
export function TopBanner({
  text,
  cta,
  href,
  tone = "info",
  iosStore,
  icon,
  vaga = "app",
}: {
  text: string;
  cta: string | null;
  /** Destino próprio do aviso. Sem ele, o link é do plano: /assinar no navegador, Meu plano no app da loja. */
  href?: string;
  tone?: Tone;
  iosStore?: boolean;
  /** Com ícone, a faixa vira vidro flutuante para quem tem a chave. */
  icon?: IconName;
  /** Lugar da faixa de vidro no alto: o saldo pode aparecer junto com a do plano e fica abaixo dela. */
  vaga?: "app" | "uso";
}) {
  const t = useTranslations("ui.faixa");
  // No app da loja nada convida a pagar. Para pagar, só o navegador, e só depois de saber que é ele
  const native = useNativeShell(iosStore);
  const pay = useSettled() && !native;
  const glass = useGlass();
  const to = href ?? (pay ? "/assinar" : "/ajustes/plano");
  const label = href || pay ? cta : t("verPlano");
  if (glass && icon) {
    return (
      <FaixaVidro
        vaga={vaga}
        urgente={tone === "stop"}
        icon={
          <span aria-hidden="true" className={`grid size-10 shrink-0 place-items-center rounded-full ${TONES[tone].icon}`}>
            <Icon name={icon} size={20} />
          </span>
        }
        action={
          cta ? (
            <BotaoLink acao href={to} className="shrink-0">
              {label}
            </BotaoLink>
          ) : null
        }
      >
        {text}
      </FaixaVidro>
    );
  }
  return (
    <div
      role={tone === "stop" ? "alert" : "status"}
      className={`mx-3 mt-3 flex min-h-11 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl ${TONES[tone].box} px-4 py-2 text-sm font-bold md:mx-0 md:mt-0`}
    >
      <span>{text}</span>
      {cta ? (
        <Link href={to} className={TONES[tone].link}>
          {label}
        </Link>
      ) : null}
    </div>
  );
}
