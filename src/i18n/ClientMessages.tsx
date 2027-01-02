"use client";

import { use, type ReactNode } from "react";
import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import ptBR from "../../messages/pt-BR";
import type { Locale } from "./locales";

// O português vai junto com o app: a hidratação não espera outro arquivo e funciona se a internet cair logo após abrir.
// Os outros idiomas são um arquivo por idioma, em cache no navegador, em vez de textos dentro de cada página.
const load = {
  en: () => import("../../messages/en"),
  es: () => import("../../messages/es"),
} satisfies Record<string, () => Promise<{ default: AbstractIntlMessages }>>;
const cache = new Map<keyof typeof load, Promise<{ default: AbstractIntlMessages }>>();

function messagesOf(locale: keyof typeof load) {
  let promise = cache.get(locale);
  if (!promise) {
    promise = load[locale]();
    // Falhou (sem internet): a próxima renderização tenta de novo
    promise.catch(() => cache.delete(locale));
    cache.set(locale, promise);
  }
  return promise;
}

export function ClientMessages({ locale, children }: { locale: Locale; children: ReactNode }) {
  return (
    <NextIntlClientProvider locale={locale} timeZone="America/Sao_Paulo" messages={locale === "pt-BR" ? ptBR : use(messagesOf(locale)).default}>
      {children}
    </NextIntlClientProvider>
  );
}
