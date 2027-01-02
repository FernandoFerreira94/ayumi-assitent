// Textos do Painel em português para as funções puras quando ninguém passa o tradutor.
import { createTranslator } from "use-intl/core";
import painel from "../../messages/pt-BR/painel.json";
import type { Traduz } from "./entrada-pt";

export const ptPainel = createTranslator({ locale: "pt-BR", messages: { painel }, namespace: "painel" }) as unknown as Traduz;
