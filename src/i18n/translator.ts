// Sem React, para o worker: `next-intl` quebra com --conditions=react-server.
import { createTranslator } from "use-intl/core";
import en from "../../messages/en";
import es from "../../messages/es";
import ptBR from "../../messages/pt-BR";
import type { Locale } from "./locales";

const messages = { "pt-BR": ptBR, en, es };

export const translatorFor = (locale: Locale) =>
  createTranslator({ locale, messages: messages[locale], timeZone: "America/Sao_Paulo" });
export type Translator = ReturnType<typeof translatorFor>;
