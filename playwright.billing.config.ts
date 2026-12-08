import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

// E2E com a cobrança LIGADA (BILLING_ENABLED=true), sem chamar o Mercado Pago: o estado vem do banco (fixture `billing`).
// O servidor sobe na 3101 com `next start` e REUSA o build feito por `pnpm test:e2e` (que roda `pnpm build`):
// rode `pnpm test:e2e` (ou `pnpm build`) antes. BILLING_ENABLED é lido em tempo de execução, então o mesmo build serve.
const baseServer = Array.isArray(base.webServer) ? base.webServer[0] : base.webServer;
const iphone = base.projects!.find((p) => p.name === "iphone-15")!;

export default defineConfig({
  ...base,
  testIgnore: undefined,
  // Poucos testes; em paralelo, 5 páginas frias no mesmo `next start` estouravam os 30 s localmente
  fullyParallel: false,
  workers: 1,
  projects: [{ ...iphone, testIgnore: undefined, testMatch: /cobranca-ligada\.spec\.ts/ }],
  use: { ...base.use, baseURL: "http://localhost:3101" },
  webServer: {
    ...baseServer!,
    command: "pnpm exec next start -p 3101",
    url: "http://localhost:3101/login",
    env: { ...baseServer!.env, BILLING_ENABLED: "true", BETTER_AUTH_URL: "http://localhost:3101" },
  },
});
