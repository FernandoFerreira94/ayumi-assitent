import { test as anonymous } from "@playwright/test";
import { expect, test } from "./fixtures";

// O CI roda sem BILLING_ENABLED nem BILLING_CHECKOUT_ENABLED

anonymous("visitante vê o plano e vai ao login com a escolha na URL", async ({ page }) => {
  await page.goto("/assinar");
  await expect(page.getByRole("heading", { level: 1, name: "Plano Individual" })).toBeVisible();
  await expect(page.getByText("R$").first()).toBeVisible();
  await page.getByRole("link", { name: "Criar conta ou entrar" }).click();
  await expect(page).toHaveURL(/\/login\?plano=individual&ia=0&periodo=m/);
});

anonymous.describe("no aplicativo da loja", () => {
  anonymous.use({ userAgent: "Mozilla/5.0 (iPhone) AppleWebKit/605.1.15 BubblyApp/1.0" });

  anonymous("sem preço e sem link para pagar, com a volta para a agenda", async ({ page }) => {
    await page.goto("/assinar");
    await expect(page.getByRole("heading", { name: "Esta página não abre no aplicativo" })).toBeVisible();
    await expect(page.getByText("R$")).toHaveCount(0);
    await expect(page.getByRole("main").getByRole("link")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Voltar para a agenda" })).toHaveAttribute("href", "/agenda");
  });
});

test("logada com o cadastro fechado vê que abre em breve", async ({ page }) => {
  await page.goto("/assinar");
  await expect(page.getByText("O cadastro do pagamento abre em breve.")).toBeVisible();
});
