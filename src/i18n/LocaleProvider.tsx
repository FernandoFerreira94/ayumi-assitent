import type { ReactNode } from "react";
import { getLocale } from "next-intl/server";
import { ClientMessages } from "./ClientMessages";
import type { Locale } from "./locales";

/**
 * Lê o cookie: usar só dentro do que já é dinâmico (um <Suspense> da própria página).
 * No layout raiz esvaziaria a primeira pintura de todas as telas.
 */
export async function LocaleProvider({ children }: { children: ReactNode }) {
  return <ClientMessages locale={(await getLocale()) as Locale}>{children}</ClientMessages>;
}
