// Tradutor para o que não é componente (toasts, plugins do app): o idioma que a página está mostrando agora.
// Quem mantém é o `BaseMessages`; até ele carregar, português.
import { createTranslator, type AbstractIntlMessages } from "use-intl/core";
import ptBR from "../../messages/pt-BR";
import type { Traduz } from "./entrada-pt";
import type { Locale } from "./locales";

let atual: { locale: Locale; messages: AbstractIntlMessages } = { locale: "pt-BR", messages: ptBR };

export function definirAgora(locale: Locale, messages: AbstractIntlMessages) {
  atual = { locale, messages };
}

export function agora(namespace: string): Traduz {
  return createTranslator({ ...atual, namespace }) as unknown as Traduz;
}
