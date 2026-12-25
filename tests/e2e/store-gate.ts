import type { Page } from "@playwright/test";

/**
 * Com a chave da App Store ligada, o iPhone de teste vê "Baixe o Bubbly" antes do formulário. Quem testa o formulário
 * entra como quem já escolheu continuar pelo navegador; com a chave desligada não muda nada.
 */
export const passStoreGate = (page: Page) =>
  page.addInitScript(() => {
    try {
      sessionStorage.setItem("bubbly:seguir-no-navegador", "1");
    } catch {
      // página sem origem (about:blank) não tem armazenamento
    }
  });
