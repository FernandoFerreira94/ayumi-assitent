import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { languagesEnabled } from "./flag";
import { DEFAULT_LOCALE, LANG_COOKIE, isLocale, matchLocale, type Locale } from "./locales";

/** Cookie da escolha; sem ele (e com o idioma aberto a todos), o do navegador. */
async function pageLocale(): Promise<Locale> {
  if (process.env.IDIOMAS === "off") return DEFAULT_LOCALE;
  const saved = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLocale(saved)) return saved;
  if (!languagesEnabled(null)) return DEFAULT_LOCALE;
  const accept = (await headers()).get("accept-language") ?? "";
  return matchLocale(accept.split(",").map((t) => t.split(";")[0]!.trim())) ?? DEFAULT_LOCALE;
}

export default getRequestConfig(async () => {
  const locale = await pageLocale();
  return { locale, timeZone: "America/Sao_Paulo", messages: (await import(`../../messages/${locale}`)).default };
});
