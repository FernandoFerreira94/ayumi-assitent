import { expect, test } from "@playwright/test";
import { passStoreGate } from "./store-gate";
import { tecladoFalso } from "./teclado-falso";

// Celular pequeno: é onde a folha e o teclado mais apertam
test.use({ viewport: { width: 375, height: 667 } });
test.beforeEach(({ page }) => passStoreGate(page));

test("criar conta com o teclado aberto: a senha e o botão ficam na parte visível", async ({ page, context }) => {
  await tecladoFalso(context);
  await page.goto("/login");
  const mascote = page.locator("[data-mascote]");
  await expect(mascote).toHaveCount(1);
  await page.getByRole("button", { name: "Criar conta" }).click();
  const senha = page.getByLabel("Crie uma senha");
  await senha.focus();
  const teclado = 300;
  await page.evaluate((px) => (window as unknown as { __teclado: (px: number) => void }).__teclado(px), teclado);

  const visivel = 667 - teclado;
  const dentro = async (alvo: import("@playwright/test").Locator) => {
    const b = await alvo.boundingBox();
    return !!b && b.y >= 0 && b.y + b.height <= visivel + 1;
  };
  const criar = page.getByRole("button", { name: "Criar conta" });
  await expect.poll(() => dentro(criar)).toBe(true);
  await expect.poll(() => dentro(senha)).toBe(true);
  // O campo não pode estar atrás do botão
  const campo = (await senha.boundingBox())!;
  expect(campo.y + campo.height).toBeLessThanOrEqual((await criar.boundingBox())!.y + 1);
});

test("trocar de tela não deixa sobra: um mascote, um formulário e nenhuma cópia", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Continuar com e-mail" }).click();
  await page.getByRole("button", { name: "Voltar" }).click();
  await page.getByRole("button", { name: "Criar conta" }).click();
  await expect(page.getByRole("heading", { name: "Vamos criar sua conta." })).toBeVisible();
  await expect(page.locator("[data-fantasma]")).toHaveCount(0);
  await expect(page.locator("[data-cena]")).toHaveCount(1);
  await expect(page.locator("[data-mascote]")).toHaveCount(1);
});
