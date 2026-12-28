import type { Page } from "@playwright/test";
import postgres from "postgres";
import { expect, test } from "./fixtures";
import { salaoComBia } from "./salao";

test.use({ pageToursDone: false });

const PAGINAS = [
  { path: "/financeiro", titulos: ["Seu mês em um número", "Gastou? Lance aqui"] },
  { path: "/clientes", titulos: ["Traga seus clientes", "Ache em segundos"] },
  { path: "/recursos", titulos: ["Ligue só o que você usa", "Comissão no automático"] },
] as const;

/** A resposta de uma server action: o balão fecha na hora e o banco grava depois. */
const gravou = (page: Page) =>
  page.waitForResponse((r) => r.request().method() === "POST" && !!r.request().headers()["next-action"]);

/** O cartão inteiro na tela (depois de o destaque rolar) e, com SHOT_DIR, o print do balão. */
async function cabeNaTela(page: Page, print: string) {
  const card = page.locator(".tour-card");
  await expect
    .poll(async () => {
      const b = await card.boundingBox();
      const v = page.viewportSize()!;
      return b ? b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width && b.y + b.height <= v.height : false;
    })
    .toBe(true);
  if (process.env.SHOT_DIR) {
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${process.env.SHOT_DIR}/${test.info().project.name}-${print}.png` });
  }
}

/** Abre a página e espera a hidratação: sem isso "não tem tour" passaria antes de o tour poder aparecer. */
async function semTour(page: Page, url: string) {
  await page.goto(url);
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator(".tour")).toHaveCount(0);
}

for (const { path, titulos } of PAGINAS) {
  test(`${path}: 2 balões na primeira visita e nunca mais`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(path);
    const card = page.locator(".tour-card");
    await expect(card.getByRole("heading", { name: titulos[0] })).toBeVisible();
    await expect(card.getByText("1 de 2")).toBeVisible();
    // O destaque existe: balão centralizado significaria alvo sumido da tela
    await expect(page.locator(".tour-hole")).toBeVisible();
    await cabeNaTela(page, `${path.slice(1)}-1`);
    await card.getByRole("button", { name: "Próximo" }).click();

    await expect(card.getByRole("heading", { name: titulos[1] })).toBeVisible();
    await expect(page.locator(".tour-hole")).toBeVisible();
    await cabeNaTela(page, `${path.slice(1)}-2`);
    const saved = gravou(page);
    await card.getByRole("button", { name: "Entendi" }).click();
    await expect(card).toBeHidden();
    await saved;

    await semTour(page, path);
  });
}

test("Pular em Clientes não marca o Financeiro", async ({ page }) => {
  await page.goto("/clientes");
  const card = page.locator(".tour-card");
  const saved = gravou(page);
  await card.getByRole("button", { name: "Pular" }).click();
  await saved;

  await page.goto("/financeiro");
  await expect(card.getByRole("heading", { name: "Seu mês em um número" })).toBeVisible();
});

test("quem chega por link com busca, filtro ou folha não vê o tour", async ({ page }) => {
  await semTour(page, "/clientes?q=ana");
  await semTour(page, "/clientes?f=sumidas");
  await page.goto("/financeiro?abrir=despesa");
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(page.locator(".tour")).toHaveCount(0);
});

test("a aba Equipe do Financeiro não tem tour", async ({ page }) => {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  await salaoComBia(page, sql, "17");
  await sql.end();
  await semTour(page, "/financeiro?aba=equipe");
  await expect(page.getByRole("navigation", { name: "Mês" })).toBeVisible();
});

test.describe("antes do tour do app", () => {
  test.use({ tourDone: false });

  test("Clientes mostra só o tour principal", async ({ page }) => {
    await page.goto("/clientes");
    await expect(page.getByRole("heading", { name: "Tudo começa aqui" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.locator(".tour")).toHaveCount(1);
  });
});

test.describe("rever", () => {
  test.use({ pageToursDone: true });

  test("Rever o tour do app faz as páginas explicarem de novo", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await semTour(page, "/clientes");
    await page.goto("/ajustes?aba=conta");
    const reset = gravou(page);
    await page.getByRole("button", { name: "Rever o tour do app" }).click();
    await reset;
    const card = page.locator(".tour-card");
    await card.getByRole("button", { name: "Próximo" }).click();
    await card.getByRole("button", { name: "Entendi" }).click();
    await expect(card).toBeHidden();

    await page.goto("/clientes");
    await expect(card.getByRole("heading", { name: "Traga seus clientes" })).toBeVisible();
  });
});
