import { test as anonymous } from "@playwright/test";
import appStore from "../../src/features/install/app-store.json";
import { expect, test } from "./fixtures";
import { passStoreGate } from "./store-gate";

// Sem sessão: o login de quem já entrou redireciona para a agenda
anonymous("no iPhone, o login ensina a pôr o app na tela de início", async ({ page }) => {
  anonymous.skip(appStore.live, "com o app na App Store não se ensina a tela de início");
  await page.goto("/login");
  await page.getByRole("button", { name: "Como instalar o app no celular" }).click();
  await expect(page.getByRole("heading", { name: "Instalar na tela de início" })).toBeVisible();
  await expect(page.getByText("Adicionar à Tela de Início")).toBeVisible();
  // O passo a passo do Android só aparece no Android ou no computador
  await expect(page.getByText("Instalar app")).toHaveCount(0);
});

anonymous("no iPhone, com o app na App Store, o login mostra o selo e não os passos", async ({ page }) => {
  anonymous.skip(!appStore.live, "chave da App Store desligada");
  await passStoreGate(page);
  await page.goto("/login");
  await expect(page.getByRole("link", { name: "Baixar na App Store" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Como instalar o app no celular" })).toHaveCount(0);
});

test("aberto pelo ícone (já instalado), o botão some", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) =>
      q.includes("standalone")
        ? ({ ...real(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} } as MediaQueryList)
        : real(q);
  });
  await page.goto("/ajustes?aba=conta");
  await expect(page.getByRole("button", { name: "Rever o tour do app" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Como instalar o app no celular" })).toHaveCount(0);
});

anonymous("ícone da tela de início do iPhone está publicado", async ({ request }) => {
  const res = await request.get("/apple-icon.png");
  expect(res.ok()).toBe(true);
  expect(res.headers()["content-type"]).toContain("image/png");
});
