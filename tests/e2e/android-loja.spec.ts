import { expect, test } from "@playwright/test";
import appStore from "../../src/features/install/app-store.json";
import { SITE_PLAN_COOKIE } from "../../src/features/billing/site-choice";
import { INVITE_COOKIE } from "../../src/features/team/invite";

const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0 Mobile Safari/537.36";
test.use({ userAgent: ANDROID });

test("login no Android oferece a Play Store e deixa continuar", async ({ page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toHaveCount(0);
  await page.getByRole("button", { name: "Continuar pelo navegador" }).click();
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
});

test("Contratar: abre direto o formulário, nunca o cadastro, com o plano guardado", async ({ page, context }) => {
  await page.goto("/login?plano=individual&ia=0&periodo=m");
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Criar sua conta" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toHaveCount(0);
  expect((await context.cookies()).some((c) => c.name === SITE_PLAN_COOKIE)).toBe(true);
});

test("convite e link vencido abrem o formulário", async ({ page, context }) => {
  await page.goto("/login?confirmado=1&error=TOKEN_EXPIRED");
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
  await context.clearCookies();
  await page.evaluate(() => sessionStorage.clear());
  await context.addCookies([{ name: INVITE_COOKIE, value: "x", url: "http://localhost:3100" }]);
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
});

test("volta do Google com erro: o motivo aparece e a tela da loja não fica na frente", async ({ page }) => {
  await page.goto("/login?error=ACCESS_DENIED");
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
  // o formulário troca o endereço para /login: a tela da loja não pode voltar
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
});

test("sem sessionStorage, continuar funciona", async ({ page }) => {
  await page.addInitScript(() =>
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new Error("bloqueado");
      },
    }),
  );
  await page.goto("/login");
  await page.getByRole("button", { name: "Continuar pelo navegador" }).click();
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
});

test("aberto pelo ícone (já instalado), vai direto ao formulário", async ({ page }) => {
  await page.addInitScript(() => {
    const real = window.matchMedia.bind(window);
    window.matchMedia = (q: string) =>
      q.includes("standalone")
        ? ({ ...real(q), matches: true, media: q, addEventListener() {}, removeEventListener() {} } as MediaQueryList)
        : real(q);
  });
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toHaveCount(0);
});

test("app da loja (BubblyApp) não vê a tela da Play Store", async ({ browser }) => {
  const context = await browser.newContext({ userAgent: `${ANDROID} BubblyApp/0.1` });
  const page = await context.newPage();
  await page.goto("/login");
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Voltar ao site" })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Termos de uso" })).toBeVisible();
  await context.close();
});

test("depois de continuar, o selo fica no fim da login, depois dos links, e nada abaixo de Criar conta", async ({ page }) => {
  await page.goto("/login");
  await page.getByRole("button", { name: "Continuar pelo navegador" }).click();
  await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
  const badge = page.getByRole("link", { name: "Disponível no Google Play" });
  await expect(badge).toHaveCount(1);
  await expect(badge).toBeVisible();
  expect((await badge.boundingBox())!.height).toBeGreaterThanOrEqual(28);
  const terms = await page.getByRole("link", { name: "Termos de uso" }).boundingBox();
  expect((await badge.boundingBox())!.y).toBeGreaterThan(terms!.y);
  await expect(page.getByRole("button", { name: "Como instalar o app no celular" })).toHaveCount(0);
  // Só na tela de entrada: nos outros passos a folha fica curta, só com o formulário
  await page.getByRole("button", { name: "Continuar com e-mail" }).click();
  await expect(page.getByRole("heading", { name: "Que bom te ver!" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Disponível no Google Play" })).toHaveCount(0);
});

test.describe("iPhone", () => {
  test.use({
    userAgent:
      "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1",
  });
  test("chave desligada: a login segue como estava, sem tela da loja e sem selo", async ({ page }) => {
    test.skip(appStore.live, "chave da App Store ligada");
    await page.goto("/login");
    await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Disponível no Google Play" })).toHaveCount(0);
  });

  test("chave ligada: oferece a App Store, deixa continuar e mostra o selo no fim", async ({ page }) => {
    test.skip(!appStore.live, "chave da App Store desligada");
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Disponível no Google Play" })).toHaveCount(0);
    await page.getByRole("button", { name: "Continuar pelo navegador" }).click();
    await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Baixar na App Store" })).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Disponível no Google Play" })).toHaveCount(0);
  });

  test("chave ligada: volta do Google com erro não mostra a pergunta", async ({ page }) => {
    test.skip(!appStore.live, "chave da App Store desligada");
    await page.goto("/login?error=ACCESS_DENIED");
    await expect(page.getByRole("button", { name: "Continuar com o Google" })).toBeVisible();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Baixe o Bubbly" })).toHaveCount(0);
  });
});
