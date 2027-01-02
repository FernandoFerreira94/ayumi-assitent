"use client";

import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { NextIntlClientProvider, type AbstractIntlMessages } from "next-intl";
import ptBR from "../../messages/pt-BR";
import type { Locale } from "./locales";

// O português vai junto com o app: a hidratação não espera outro arquivo e funciona se a internet cair logo após abrir.
// Os outros idiomas são um arquivo por idioma, em cache no navegador, em vez de textos dentro de cada página.
const load = {
  en: () => import("../../messages/en"),
  es: () => import("../../messages/es"),
} satisfies Record<string, () => Promise<{ default: AbstractIntlMessages }>>;
const cache = new Map<Locale, Promise<AbstractIntlMessages>>([["pt-BR", Promise.resolve(ptBR)]]);

function messagesOf(locale: Locale) {
  let promise = cache.get(locale);
  if (!promise && locale !== "pt-BR") {
    promise = load[locale]().then((m) => m.default);
    // Falhou (sem internet): a próxima tentativa baixa de novo
    promise.catch(() => cache.delete(locale));
    cache.set(locale, promise);
  }
  return promise!;
}

/** O idioma que o servidor usou nesta página (os textos do navegador podem chegar um instante depois). */
export const RequestedLocale = createContext<Locale>("pt-BR");

/** Base em português para a página pronta: não espera o cookie. O idioma da pessoa entra por `LocaleProvider`. */
export function BaseMessages({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="pt-BR" timeZone="America/Sao_Paulo" messages={ptBR}>
      {children}
    </NextIntlClientProvider>
  );
}

export function ClientMessages({ locale, children }: { locale: Locale; children: ReactNode }) {
  const [first] = useState(locale);
  // Só a primeira pintura espera o arquivo (servidor e hidratação precisam dos mesmos textos)
  const initial = first === "pt-BR" ? ptBR : use(messagesOf(first));
  const [shown, setShown] = useState({ locale: first, messages: initial as AbstractIntlMessages });
  // Troca de idioma com o app aberto: os textos atuais ficam até os novos chegarem, sem suspender a tela
  useEffect(() => {
    let live = true;
    messagesOf(locale).then(
      (messages) => live && setShown((s) => (s.locale === locale ? s : { locale, messages })),
      () => {},
    );
    return () => {
      live = false;
    };
  }, [locale]);
  // A página pronta sai em pt-BR: o `lang` acompanha o idioma mostrado
  useEffect(() => {
    document.documentElement.lang = shown.locale;
  }, [shown.locale]);
  return (
    <NextIntlClientProvider locale={shown.locale} timeZone="America/Sao_Paulo" messages={shown.messages}>
      <RequestedLocale value={locale}>{children}</RequestedLocale>
    </NextIntlClientProvider>
  );
}
