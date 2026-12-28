import type { Locator, Page } from "@playwright/test";
import { expect } from "./fixtures";

/**
 * Toca no último botão da conferência. Ele ignora toques nos primeiros 500 ms depois de ficar disponível, e a trava
 * não aparece na tela: não há o que o Playwright esperar além do tempo.
 */
export async function confirmaConferencia(page: Page, botao: string, pergunta: Page | Locator = page) {
  const ultimo = pergunta.getByRole("button", { name: botao });
  await expect(ultimo).toBeEnabled();
  await page.waitForTimeout(600);
  await ultimo.click();
}
