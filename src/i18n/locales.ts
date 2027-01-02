// Puro: serve ao servidor, ao navegador, ao worker e ao script do <head>.
export const LOCALES = ["pt-BR", "en", "es"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "pt-BR";
export const LANG_COOKIE = "bubbly_lang";

export const isLocale = (v: unknown): v is Locale => (LOCALES as readonly unknown[]).includes(v);

/** Primeiro idioma do aparelho que o app fala: "es-419" vale "es". */
export function matchLocale(tags: readonly string[]): Locale | null {
  for (const tag of tags) {
    const base = tag.toLowerCase().split("-")[0];
    if (base === "pt") return "pt-BR";
    if (base === "en" || base === "es") return base;
  }
  return null;
}

// Fusos do Brasil e de Portugal (português) e dos países de língua espanhola; o resto lê inglês.
const PT_ZONES = new Set(
  (
    "America/Sao_Paulo America/Bahia America/Belem America/Fortaleza America/Recife America/Maceio America/Manaus " +
    "America/Cuiaba America/Campo_Grande America/Porto_Velho America/Porto_Acre America/Boa_Vista America/Rio_Branco " +
    "America/Eirunepe America/Noronha America/Araguaina America/Santarem Europe/Lisbon Atlantic/Madeira Atlantic/Azores"
  ).split(" "),
);
const ES_ZONES = new Set(
  (
    "America/Buenos_Aires America/Cordoba America/Catamarca America/Jujuy America/Mendoza America/Montevideo " +
    "America/Asuncion America/Santiago America/Punta_Arenas America/La_Paz America/Lima America/Bogota " +
    "America/Guayaquil America/Caracas America/Panama America/Costa_Rica America/Managua America/Tegucigalpa " +
    "America/El_Salvador America/Guatemala America/Mexico_City America/Monterrey America/Cancun America/Merida " +
    "America/Tijuana America/Hermosillo America/Chihuahua America/Ciudad_Juarez America/Ojinaga America/Mazatlan " +
    "America/Matamoros America/Bahia_Banderas America/Havana America/Santo_Domingo America/Puerto_Rico " +
    "Europe/Madrid Atlantic/Canary Africa/Ceuta Pacific/Galapagos Pacific/Easter"
  ).split(" "),
);

/** País pelo fuso do aparelho, sem pedir GPS. */
export function localeFromTimeZone(tz: string): Locale {
  if (PT_ZONES.has(tz)) return "pt-BR";
  if (ES_ZONES.has(tz) || tz.startsWith("America/Argentina/")) return "es";
  return "en";
}

/** Sugestão do primeiro contato: o idioma do aparelho vence o país. */
export const suggestLocale = (tags: readonly string[], tz: string): Locale => matchLocale(tags) ?? localeFromTimeZone(tz);

/** Roda no <head>: as páginas saem prontas em pt-BR e o `lang` segue o cookie antes da pintura. */
export const langGate = `(function(){try{var m=document.cookie.match(/(?:^|; )${LANG_COOKIE}=(${LOCALES.join("|")})(?:;|$)/);if(m)document.documentElement.lang=m[1]}catch(e){}})()`;
