"use client";

import Link from "next/link";
import { Mascot } from "@/components/brand/Mascot";
import { Botao } from "@/components/ui/Botao";
import { FEEDBACK_MOOD } from "@/components/brand/moods";
import { useTranslations } from "next-intl";

type Props = {
  title?: string;
  message?: string;
  onRetry?: () => void;
  homeHref?: string;
  homeLabel?: string;
};

export function ErrorState({
  title,
  message,
  onRetry,
  homeHref = "/agenda",
  homeLabel,
}: Props) {
  const t = useTranslations("ui");
  return (
    <div role="alert" className="mx-auto grid max-w-xs justify-items-center gap-2 px-4 py-14 text-center">
      <Mascot mood={FEEDBACK_MOOD.error} size={84} />
      <h2 className="text-lg font-bold">{title ?? t("erroTitulo")}</h2>
      <p className="text-sm text-muted">{message ?? t("erroTexto")}</p>
      <div className="mt-3 grid w-full gap-2">
        {onRetry ? (
          <Botao type="button" onClick={onRetry} className="btn-tint min-h-12 rounded-2xl px-5 font-bold">
            {t("tentarDeNovo")}
          </Botao>
        ) : null}
        <Link href={homeHref} className="grid min-h-11 place-items-center font-bold text-primary-text">
          {homeLabel ?? t("voltarAgenda")}
        </Link>
      </div>
    </div>
  );
}
