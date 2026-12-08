import { expect, test } from "./fixtures";

// O CI roda sem BILLING_ENABLED: a seção Plano não existe para ninguém
test.describe("Plano com a cobrança desligada (padrão)", () => {
  test("a lista de Ajustes não tem a linha Plano", async ({ page }) => {
    await page.goto("/ajustes");
    await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible();
    await expect(page.getByRole("link", { name: /^Plano/ })).toHaveCount(0);
  });

  test("/ajustes/plano responde 404", async ({ page }) => {
    const res = await page.goto("/ajustes/plano");
    expect(res?.status()).toBe(404);
  });
});
