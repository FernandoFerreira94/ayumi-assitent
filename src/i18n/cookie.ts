import { LANG_COOKIE, type Locale } from "./locales";

export const LANG_MAX_AGE = 60 * 60 * 24 * 365;

/** Legível no navegador: o script do <head> e o LocaleSync usam. */
export const langCookieOptions = (secure: boolean) => ({
  path: "/",
  maxAge: LANG_MAX_AGE,
  sameSite: "lax" as const,
  secure,
});

export const langSetCookie = (locale: Locale, secure: boolean) =>
  `${LANG_COOKIE}=${locale}; Path=/; Max-Age=${LANG_MAX_AGE}; SameSite=Lax${secure ? "; Secure" : ""}`;

/** Grava no navegador (só no cliente). */
export function writeLangCookie(locale: Locale) {
  document.cookie = langSetCookie(locale, location.protocol === "https:");
}
