import { isPlatformAdmin } from "@/features/admin/access";
import { DEFAULT_LOCALE, isLocale, type Locale } from "./locales";

type Env = Record<string, string | undefined>;

/** `IDIOMAS`: vazio ou `admin` = só `ADMIN_USER_IDS`; `on` = todos (inclusive quem visita); `off` = ninguém. */
export function languagesEnabled(userId: string | null | undefined, env: Env = process.env): boolean {
  if (env.IDIOMAS === "off") return false;
  if (env.IDIOMAS === "on") return true;
  return isPlatformAdmin(userId, env.ADMIN_USER_IDS ?? "");
}

export function effectiveLocale(saved: string | null | undefined, enabled: boolean): Locale {
  return enabled && isLocale(saved) ? saved : DEFAULT_LOCALE;
}

/** Idioma que o aparelho deve assumir; null = conta nova que ainda vai escolher (fica o do aparelho). */
export function syncTarget(saved: string | null | undefined, enabled: boolean, newAccount: boolean): Locale | null {
  if (enabled && newAccount && !isLocale(saved)) return null;
  return effectiveLocale(saved, enabled);
}
