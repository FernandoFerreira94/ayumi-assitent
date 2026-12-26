import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";
import { assertTestDatabase } from "./db-guard";

// Antes de qualquer teste: nunca rodar contra um banco que não seja o local de teste
assertTestDatabase();

afterEach(() => cleanup());
// No Liquid Glass a folha desmontada aberta ainda faz a saída no body: não pode sobrar para o próximo teste
beforeEach(() => globalThis.document?.querySelectorAll("[data-saindo]").forEach((e) => e.remove()));
