"use client";

import { Icon } from "@/components/ui/Icon";
import { LOCALES, type Locale } from "../locales";
import { NOMES } from "./textos";

/** Os três idiomas, com a marca no escolhido. Usado no primeiro contato e em Ajustes. */
export function LanguageList({
  value,
  onChange,
  disabled,
}: {
  value: Locale;
  onChange: (locale: Locale) => void;
  disabled?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label={TITULO[value]} className="grid gap-2">
      {LOCALES.map((locale) => {
        const on = locale === value;
        return (
          <button
            key={locale}
            type="button"
            role="radio"
            aria-checked={on}
            lang={locale}
            disabled={disabled}
            onClick={() => onChange(locale)}
            className={`flex min-h-12 w-full items-center justify-between gap-3 rounded-full px-5 text-base font-bold disabled:opacity-70 ${on ? "btn-tint" : "btn-glass"}`}
          >
            {NOMES[locale]}
            {on ? <Icon name="check" className="size-5" /> : null}
          </button>
        );
      })}
    </div>
  );
}

const TITULO: Record<Locale, string> = { "pt-BR": "Idioma", en: "Language", es: "Idioma" };
