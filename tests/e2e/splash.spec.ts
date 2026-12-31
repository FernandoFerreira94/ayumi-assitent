import { expect, test } from "@playwright/test";
import { test as comConta } from "./fixtures";
import { passStoreGate } from "./store-gate";

// O splash some em teste automatizado (navigator.webdriver); aqui finge ser uma pessoa abrindo o app
test.beforeEach(async ({ context, page }) => {
  await passStoreGate(page);
  await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
});

test("abrir o app sem conta: a abertura vira o login; recarregar na mesma abertura não repete", async ({ page }) => {
  await page.goto("/login");
  const splash = page.locator(".splash");
  await expect(splash).toBeVisible();
  await expect(splash).toContainText("sua agenda com carinho");
  // Não segura o toque: o login por baixo já responde
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeEnabled();
  await expect(splash).toHaveCount(0, { timeout: 7000 });
  // O login entrou: título à vista e o mascote no lugar dele
  await expect(page.getByRole("heading", { level: 1 })).toHaveCSS("opacity", "1");
  await expect(page.locator("html")).not.toHaveAttribute("data-abertura");
  await expect(page.locator(".pal-mascote")).toBeInViewport();

  await page.reload();
  await expect(page.locator(".splash")).toBeHidden();
});

comConta("abrir o app com conta: a abertura vira o Painel e o mascote chega ao topo", async ({ context, page }) => {
  await passStoreGate(page);
  await context.addInitScript(() => Object.defineProperty(navigator, "webdriver", { get: () => false }));
  await page.goto("/agenda");
  await expect(page.locator(".splash")).toBeVisible();
  await expect(page.locator(".splash")).toHaveCount(0, { timeout: 7000 });
  // O mascote do topo ficou escondido enquanto o da abertura voava: tem de reaparecer
  await expect(page.locator("[data-abertura-alvo]").first()).toBeVisible();
  await expect(page.locator("[data-abertura-alvo]").first()).toHaveCSS("opacity", "1");
});

test("sem movimento: a abertura só esmaece", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await expect(page.locator(".splash")).toBeVisible();
  await expect(page.locator(".splash")).toHaveCount(0, { timeout: 7000 });
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
});

test("o nome é a marca: bubbly em Nunito grossa, com as bolhinhas subindo", async ({ page }) => {
  await page.goto("/login");
  const word = page.getByRole("img", { name: "bubbly" }).locator(":scope > span");
  const [weight, bubbles] = await word.evaluate((el) => [
    getComputedStyle(el).fontWeight,
    el.querySelectorAll("span[aria-hidden='true']").length,
  ]);
  expect(weight).toBe("900");
  expect(bubbles).toBe(2);
});
