import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach, vi } from "vitest";
import { assertTestDatabase } from "./db-guard";

// Antes de qualquer teste: nunca rodar contra um banco que não seja o local de teste
assertTestDatabase();

afterEach(() => cleanup());
// No Liquid Glass a folha desmontada aberta ainda faz a saída no body: não pode sobrar para o próximo teste
beforeEach(() => globalThis.document?.querySelectorAll("[data-saindo]").forEach((e) => e.remove()));

// Componentes traduzidos renderizados sem provedor: os textos saem em português, como no app
vi.mock("next-intl", async (original) => {
  const { createTranslator } = await import("use-intl/core");
  const messages = (await import("../messages/pt-BR")).default;
  const cache = new Map<string, unknown>();
  return {
    ...(await original<typeof import("next-intl")>()),
    useLocale: () => "pt-BR",
    useTranslations: (namespace?: never) => {
      const key = String(namespace);
      if (!cache.has(key)) cache.set(key, createTranslator({ locale: "pt-BR", messages, namespace }));
      return cache.get(key);
    },
  };
});
