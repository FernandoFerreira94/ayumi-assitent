"use client";

import { useTranslations } from "next-intl";
import type { ComponentProps, ElementType } from "react";
import { Vidro } from "@/components/ui/Vidro";
import { useGlass } from "@/features/glass/useGlass";

/** Botão do alto da entrada (voltar, pular): vidro claro, como as outras pílulas. */
export function BotaoPalco<C extends ElementType = "button">({
  como,
  className = "",
  children,
  ...props
}: { como?: C } & Omit<ComponentProps<C>, "como">) {
  const glass = useGlass();
  const Tag = (como ?? "button") as ElementType;
  return (
    <Tag {...(como ? {} : { type: "button" })} {...props} data-glass-host={glass ? "" : undefined} className={`pal-vidro ${className}`}>
      {glass ? <Vidro /> : null}
      {children}
    </Tag>
  );
}

export function SetaVoltar() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-[22px]"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.4"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="m15 18-6-6 6-6" />
    </svg>
  );
}

export function VoltarPalco({ onClick }: { onClick: () => void }) {
  const t = useTranslations("comum");
  return (
    <BotaoPalco aria-label={t("voltar")} onClick={onClick} className="so-icone">
      <SetaVoltar />
    </BotaoPalco>
  );
}
