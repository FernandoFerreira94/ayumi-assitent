import { expect, test } from "./fixtures";

// Roda só em playwright.billing.config.ts (BILLING_ENABLED=true). O estado de cobrança vem da fixture `billing`.
test.describe("Plano sem assinatura", () => {
  test("Ajustes tem a linha Plano e /ajustes/plano oferece escolher plano", async ({ page }) => {
    await page.goto("/ajustes");
    await expect(page.getByRole("link", { name: /^Plano/ })).toBeVisible();
    await page.goto("/ajustes/plano");
    await expect(page.getByRole("region", { name: "Plano" })).toContainText("Ainda sem plano");
    await expect(page.getByRole("button", { name: "Escolher plano" })).toBeVisible();
  });
});

test.describe("Plano Empresa ativo", () => {
  test.use({ billing: "empresa" });

  test("/ajustes/plano mostra o plano e o status", async ({ page }) => {
    await page.goto("/ajustes/plano");
    const card = page.getByRole("region", { name: "Plano" });
    await expect(card).toContainText("Empresa 2 a 3");
    await expect(card).toContainText("Assinatura ativa");
    await page.goto("/ajustes");
    await expect(page.getByRole("link", { name: /^Plano/ })).toContainText("Ativo");
  });
});

test.describe("Conta só para consulta", () => {
  test.use({ billing: "read_only" });

  test("a agenda mostra a faixa com Reativar", async ({ page }) => {
    await page.goto("/agenda");
    const faixa = page.getByRole("status").filter({ hasText: "Conta só para consulta" });
    await expect(faixa).toBeVisible();
    await expect(faixa.getByRole("link", { name: "Reativar" })).toHaveAttribute("href", "/ajustes/plano");
  });

  test("gravar é bloqueado com o aviso de reativar", async ({ page }) => {
    await page.goto("/servicos");
    await page.getByRole("button", { name: "Criar serviço" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByRole("textbox", { name: "Nome", exact: true }).fill("Manicure");
    await sheet.getByRole("textbox", { name: /Preço/ }).fill("40,00");
    await sheet.getByRole("button", { name: "Criar serviço" }).click();
    await expect(page.getByText("Sua conta está só para consulta. Reative o plano para voltar a agendar.")).toBeVisible();
    await expect(page.getByText("Serviço criado")).toHaveCount(0);
  });
});

test.describe("Conta encerrada", () => {
  test.use({ billing: "closed" });

  test("abrir a agenda leva a /conta-encerrada, sem barra de navegação", async ({ page }) => {
    await page.goto("/agenda");
    await expect(page).toHaveURL(/\/conta-encerrada$/);
    await expect(page.getByRole("heading", { level: 1, name: "Conta encerrada" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Começar de novo" })).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Navegação" })).toHaveCount(0);
  });
});
