"use client";

import { useTranslations } from "next-intl";
import { Icon } from "@/components/ui/Icon";
import { useIosStoreApp } from "@/features/install/useNativeShell";

/**
 * Aviso dos 7 dias grátis. Só no login, e só no aparelho em que nenhuma conta entrou ainda (`conta-no-aparelho.ts`).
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
