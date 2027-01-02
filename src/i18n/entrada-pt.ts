// Textos da entrada em português para as funções puras (resumo e horários) quando ninguém passa o tradutor.
import { createTranslator } from "use-intl/core";
import entrada from "../../messages/pt-BR/entrada.json";

export type Traduz = ((key: string, values?: Record<string, string | number>) => string) & { has?: (key: string) => boolean };

const t = createTranslator({ locale: "pt-BR", messages: { entrada }, namespace: "entrada" });
export const ptEntrada = t as unknown as Traduz;
