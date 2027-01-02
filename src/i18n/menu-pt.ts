// Textos do menu e da lista de Ajustes em português para as funções puras quando ninguém passa o tradutor.
import { createTranslator } from "use-intl/core";
import ajustes from "../../messages/pt-BR/ajustes.json";
import menu from "../../messages/pt-BR/menu.json";
import type { Traduz } from "./entrada-pt";

export const ptAjustes = createTranslator({ locale: "pt-BR", messages: { ajustes }, namespace: "ajustes" }) as unknown as Traduz;
export const ptMenu = createTranslator({ locale: "pt-BR", messages: { menu }, namespace: "menu" }) as unknown as Traduz;
