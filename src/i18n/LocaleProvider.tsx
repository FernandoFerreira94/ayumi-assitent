import type { ReactNode } from "react";
import { getLocale } from "next-intl/server";
import { ClientMessages } from "./ClientMessages";
import type { Locale } from "./locales";

/** Lê o cookie: precisa ficar dentro de um <Suspense> (cacheComponents). */
export async function LocaleProvider({ children }: { children: ReactNode }) {
  return <ClientMessages locale={(await getLocale()) as Locale}>{children}</ClientMessages>;
}
