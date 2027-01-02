// Escritos nos três idiomas aqui, e não em messages/: precisam aparecer no idioma que a pessoa está
// escolhendo, antes de o arquivo dele chegar.
import type { Locale } from "../locales";

/** Cada idioma no próprio nome, sem bandeira (idioma não é país). */
export const NOMES: Record<Locale, string> = { "pt-BR": "Português", en: "English", es: "Español" };

export const TEXTOS: Record<Locale, { pergunta: string; continuar: string; linha: string; salvo: string; sair: string }> = {
  "pt-BR": { pergunta: "Em que idioma a gente conversa?", continuar: "Continuar", linha: "Idioma", salvo: "Idioma trocado", sair: "Sair e terminar depois" },
  en: { pergunta: "Which language should we use?", continuar: "Continue", linha: "Language", salvo: "Language changed", sair: "Leave and finish later" },
  es: { pergunta: "¿En qué idioma hablamos?", continuar: "Continuar", linha: "Idioma", salvo: "Idioma cambiado", sair: "Salir y terminar después" },
};
