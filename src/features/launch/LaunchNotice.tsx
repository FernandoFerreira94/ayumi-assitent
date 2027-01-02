"use client";

import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { useIosStoreApp } from "@/features/install/useNativeShell";

/**
 * Aviso fixo do lançamento grátis. Mesma frase no login, no "Tudo pronto" e em Ajustes, para a dona
 * nunca ser pega de surpresa: enquanto não há data de cobrança, dizemos que não há nenhuma marcada.
 * Quando a cobrança tiver data, ela é anunciada por Admin › Avisos e este texto muda em `launch.ts`.
 * No app do iPhone não aparece: fala de plano pago.
 */
export function LaunchNotice({ className = "", iosStore }: { className?: string; iosStore?: boolean }) {
  const t = useTranslations("login.aviso");
  if (useIosStoreApp(iosStore)) return null;
  return (
    <p
      role="note"
      className={`glass flex items-start gap-2.5 rounded-2xl px-4 py-3 text-left text-sm text-muted ${className}`}
    >
      <span className="mt-0.5 shrink-0 text-primary-text" aria-hidden="true">
        <Icon name="sparkles" size={16} />
      </span>
      <span>
        <strong className="font-bold text-fg">{t("titulo")}.</strong> {t("texto")}
      </span>
    </p>
  );
}
