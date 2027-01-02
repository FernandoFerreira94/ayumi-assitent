import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { DEFAULT_LOCALE, LANG_COOKIE, isLocale } from "./locales";

export default getRequestConfig(async () => {
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  const locale = isLocale(saved) ? saved : DEFAULT_LOCALE;
  return { locale, timeZone: "America/Sao_Paulo", messages: (await import(`../../messages/${locale}`)).default };
});
